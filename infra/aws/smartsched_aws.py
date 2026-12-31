#!/usr/bin/env python3
"""SmartSched AWS pod: idempotent bootstrap CLI (boto3).

    python infra/aws/smartsched_aws.py up       [--region R|auto] [--instance-type T] [--ssh-cidr CIDR] ...
    python infra/aws/smartsched_aws.py status   # inventory, alarm/budget state, orphan check, est. monthly cost
    python infra/aws/smartsched_aws.py stop | start
    python infra/aws/smartsched_aws.py down --yes   # delete everything tagged Project=smartsched (the
                                                    # budget is kept unless --delete-budget)
    python infra/aws/smartsched_aws.py cost     # month-to-date spend (Cost Explorer) + budget + estimate
    python infra/aws/smartsched_aws.py plan     # OFFLINE: what `up` creates + rendered user-data, no AWS calls
    python infra/aws/smartsched_aws.py preflight            # sts get-caller-identity with a clear error
    python infra/aws/smartsched_aws.py put-github-token --from-env POD_GITHUB_TOKEN

What `up` creates (every resource tagged Project=smartsched; see docs/deploy/AWS.md):
  IAM   smartsched-pod-role + smartsched-pod-profile (SSM core, CloudWatch agent, own /smartsched/*
        parameters, ec2:StopInstances + alarm enable/disable on ITSELF only), smartsched-budget-action-role
  EC2   security group (80/443, optional 22 from --ssh-cidr), Elastic IP, one t4g.large (Ubuntu 24.04
        arm64, 40 GB gp3 encrypted, IMDSv2 hop limit 1 so CI containers cannot read role credentials)
  CW    alarm smartsched-pod-idle-stop: CPU < 5 % for 60 min -> stop (pod CI disables the alarm's
        actions while a job runs and publishes Heartbeat/CIJobRunning metrics)
  Budget smartsched-monthly-100usd (already created by aws-oidc-bootstrap.yml; reused, created only if
        missing): $100/month, e-mail at 50/80/100 % actual + 100 % forecast, plus a budget action that
        stops the instance at 100 % actual (AWS Budgets alerts; the stop action is the cap)
  SSM   /smartsched/panel_url (+ the pod writes /smartsched/admin_* and /smartsched/app/* itself)

ARM64: ortools publishes manylinux aarch64 cp312 wheels (9.15.x), psycopg-binary/argon2/cryptography/
uvloop ship aarch64 wheels, and Playwright's mcr.microsoft.com/playwright:v1.56.1-noble image and
bundled Chromium support linux/arm64, so t4g.large is the default; --instance-type t3.large is the
x86 fallback.

Credentials: standard AWS env/profile (temporary STS keys with AWS_SESSION_TOKEN work). Every command
except `plan` first calls sts:GetCallerIdentity and exits 2 with a clear message when the keys are
expired or invalid. Re-running `up` after renewing credentials is safe (find-or-create everywhere).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shlex
import sys
import time
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, ClassVar

HERE = Path(__file__).resolve().parent

PROJECT = "smartsched"
TAG_KEY, TAG_VALUE = "Project", PROJECT
INSTANCE_NAME = "smartsched-pod"
SG_NAME = "smartsched-pod-sg"
EIP_NAME = "smartsched-pod-eip"
ROLE_NAME = "smartsched-pod-role"
PROFILE_NAME = "smartsched-pod-profile"
POD_POLICY_NAME = "smartsched-pod"
BUDGET_ROLE_NAME = "smartsched-budget-action-role"
# Created once by .github/workflows/aws-oidc-bootstrap.yml (docs/deploy/AWS-OIDC.md); `up` reuses it,
# adds any missing alert and the stop action, and only creates it when it does not exist at all.
BUDGET_NAME = "smartsched-monthly-100usd"
ALARM_NAME = "smartsched-pod-idle-stop"
SSM_PREFIX = "/smartsched"
HEARTBEAT_NAMESPACE = "SmartSched/Pod"

DEFAULT_REGION = "us-east-1"  # the user's AWS_DEFAULT_REGION; --region auto picks the cheaper EU region
NEAR_TURKIYE = ("eu-central-1", "eu-south-1")
PRICE_REGIONS = ("us-east-1", "eu-central-1", "eu-south-1")
COMPARE_TYPES = ("t4g.large", "t3.large")
DEFAULT_EMAIL = "umutk@getvivax.com"
DEFAULT_REPO = "ArioMoniri/classroombookings"
DEFAULT_DEPLOY_BRANCH = "claude/gracious-cerf-w1598m"
DEFAULT_CI_BRANCHES = ("claude/gracious-cerf-w1598m", "claude/smartsched-universal")
POD_TAG_KEY = "Pod"


@dataclass(frozen=True)
class PodSpec:
    """One pod per deploy branch (same scripts, same image; the branch's smartsched/deploy/profile.env decides
    what the first deploy loads). ``suffix == ""`` is the first pod: it keeps the names above, and its live
    resources predate the Pod tag, so it is matched by Project and other pods' resources are dropped client-side
    (``mine``); every other pod is matched by its Pod tag server-side. Names: smartsched<suffix>-pod, -pod-sg,
    ..., SSM prefix /smartsched<suffix> (a separate top-level path: one pod's `down` never lists another's)."""

    name: str
    branch: str
    suffix: str
    ci_branches: tuple[str, ...]

    @property
    def legacy(self) -> bool:
        return self.suffix == ""


PODS = {
    "gracious": PodSpec("gracious", DEFAULT_DEPLOY_BRANCH, "", DEFAULT_CI_BRANCHES),
    "universal": PodSpec("universal", "claude/smartsched-universal", "-universal", ("claude/smartsched-universal",)),
}
POD = PODS["gracious"]


def pod_names(p: PodSpec) -> dict[str, str]:
    x = f"smartsched{p.suffix}"
    return {"INSTANCE_NAME": f"{x}-pod", "SG_NAME": f"{x}-pod-sg", "EIP_NAME": f"{x}-pod-eip",
            "ROLE_NAME": f"{x}-pod-role", "PROFILE_NAME": f"{x}-pod-profile", "POD_POLICY_NAME": f"{x}-pod",
            "BUDGET_ROLE_NAME": f"{x}-budget-action-role", "BUDGET_NAME": f"{x}-monthly-100usd",
            "ALARM_NAME": f"{x}-pod-idle-stop", "SSM_PREFIX": f"/{x}"}


def resolve_pod(value: str | None) -> PodSpec:
    """`--pod gracious|universal` or a deploy branch name; default gracious."""
    if not value:
        return PODS["gracious"]
    for p in PODS.values():
        if value in (p.name, p.branch):
            return p
    known = ", ".join(f"{p.name} ({p.branch})" for p in PODS.values())
    raise BootstrapError(f"unknown pod or branch {value!r}; known: {known}")


def use_pod(p: PodSpec) -> PodSpec:
    """Point the module's resource names at pod ``p`` (called once by main before any AWS call)."""
    global POD
    globals().update(pod_names(p))
    POD = p
    return p


def mine(items: Iterable[dict[str, Any]], key: str = "Tags") -> list[dict[str, Any]]:
    """Drop resources tagged for another pod (the first pod's filters match Project only)."""
    out = []
    for it in items:
        pod = next((t.get("Value") for t in it.get(key) or [] if t.get("Key") == POD_TAG_KEY), None)
        if pod is None or pod == POD.name:
            out.append(it)
    return out
BUDGET_ALERTS = (("ACTUAL", 50.0), ("ACTUAL", 80.0), ("ACTUAL", 100.0), ("FORECASTED", 100.0))
GLOBAL_REGION = "us-east-1"  # IAM, Budgets, Cost Explorer and the Pricing API endpoint

POD_MANAGED_POLICIES = (
    "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
    "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy",
)
# AWS-managed policy documented for budget actions that run SSM stop/start documents.
BUDGET_ACTION_MANAGED_POLICY = "arn:aws:iam::aws:policy/AWSBudgetsActions_RolePolicyForResourceAdministrationWithSSM"

REGION_NAMES = {"us-east-1": "US East (N. Virginia)", "eu-central-1": "EU (Frankfurt)", "eu-south-1": "EU (Milan)"}
# Fallback list prices (USD), used only when the Pricing API cannot be reached; `up`/`status` say so.
FALLBACK_HOURLY = {
    ("us-east-1", "t4g.large"): 0.0672,
    ("us-east-1", "t3.large"): 0.0832,
    ("eu-central-1", "t4g.large"): 0.0768,
    ("eu-central-1", "t3.large"): 0.0960,
    ("eu-south-1", "t4g.large"): 0.0800,
    ("eu-south-1", "t3.large"): 0.0912,
}
FALLBACK_GP3_GB_MONTH = {"us-east-1": 0.08, "eu-central-1": 0.0952, "eu-south-1": 0.0924}
PUBLIC_IPV4_HOURLY = 0.005  # every public IPv4 (EIP attached or idle) since 2024-02
CW_ALARM_MONTHLY = 0.10
CW_CUSTOM_METRIC_MONTHLY = 0.30
POD_CUSTOM_METRICS = 2  # Heartbeat, CIJobRunning
HOURS_PER_MONTH = 730

EXPIRED_CODES = {"ExpiredToken", "ExpiredTokenException", "RequestExpired"}
INVALID_CODES = {"InvalidClientTokenId", "UnrecognizedClientException", "SignatureDoesNotMatch", "AuthFailure"}


class BootstrapError(Exception):
    """A failure with an operator-facing message (printed without a traceback)."""


# ------------------------------------------------------------------------------------------------
# small helpers
# ------------------------------------------------------------------------------------------------
def tags(name: str | None = None, extra: dict[str, str] | None = None) -> list[dict[str, str]]:
    out = [{"Key": TAG_KEY, "Value": TAG_VALUE}, {"Key": POD_TAG_KEY, "Value": POD.name},
           {"Key": "ManagedBy", "Value": "infra/aws/smartsched_aws.py"}]
    if name:
        out.append({"Key": "Name", "Value": name})
    for k, v in (extra or {}).items():
        out.append({"Key": k, "Value": v})
    return out


def tag_filter(name: str | None = None) -> list[dict[str, Any]]:
    f: list[dict[str, Any]] = [{"Name": f"tag:{TAG_KEY}", "Values": [TAG_VALUE]}]
    if not POD.legacy:
        f.append({"Name": f"tag:{POD_TAG_KEY}", "Values": [POD.name]})
    if name:
        f.append({"Name": "tag:Name", "Values": [name]})
    return f


def error_code(exc: BaseException) -> str:
    resp = getattr(exc, "response", None) or {}
    return str(resp.get("Error", {}).get("Code", ""))


def arch_for(instance_type: str) -> str:
    """Graviton families carry a 'g' after the generation digit: t4g, m7gd, c6gn (a1 is the first Graviton)."""
    family = instance_type.split(".", 1)[0]
    return "arm64" if family == "a1" or re.match(r"^[a-z]+\d+[a-z]*g", family) else "amd64"


def panel_domain(public_ip: str) -> str:
    """Free wildcard DNS: 1-2-3-4.sslip.io -> 1.2.3.4, so Caddy can get a Let's Encrypt certificate."""
    return public_ip.replace(".", "-") + ".sslip.io"


def log(msg: str) -> None:
    print(f"[smartsched-aws] {msg}", file=sys.stderr, flush=True)


def wait_for(check: Callable[[], bool], what: str, timeout: float = 600, interval: float = 5,
             sleep: Callable[[float], None] = time.sleep) -> None:
    deadline = time.monotonic() + timeout
    while True:
        if check():
            return
        if time.monotonic() > deadline:
            raise BootstrapError(f"timed out after {int(timeout)} s waiting for {what}")
        sleep(interval)


@dataclass
class Settings:
    region: str = DEFAULT_REGION
    instance_type: str = "t4g.large"
    volume_gb: int = 40
    ssh_cidr: str | None = None
    budget_usd: float = 100.0
    alert_email: str = DEFAULT_EMAIL
    admin_email: str = DEFAULT_EMAIL
    acme_email: str = DEFAULT_EMAIL
    repo: str = DEFAULT_REPO
    deploy_branch: str = DEFAULT_DEPLOY_BRANCH
    ci_branches: tuple[str, ...] = DEFAULT_CI_BRANCHES
    cpu_credits: str = "standard"
    idle_minutes: int = 60
    idle_cpu_percent: float = 5.0
    docker_version: str = ""
    budget_action: bool = True
    #: deploy-time settings ``(KEY, value, secret)`` for SSM {prefix}/bootstrap/<KEY> (bootstrap_values)
    bootstrap: tuple[tuple[str, str, bool], ...] = ()


# ------------------------------------------------------------------------------------------------
# client access (tests inject stubbed clients)
# ------------------------------------------------------------------------------------------------
class Aws:
    GLOBAL_SERVICES: ClassVar[frozenset[str]] = frozenset({"iam", "budgets", "ce", "pricing"})

    def __init__(self, region: str, session: Any = None, clients: dict[tuple[str, str], Any] | None = None):
        self.region = region
        self._session = session
        self._clients: dict[tuple[str, str], Any] = dict(clients or {})

    def client(self, service: str, region: str | None = None) -> Any:
        reg = GLOBAL_REGION if service in self.GLOBAL_SERVICES else (region or self.region)
        key = (service, reg)
        if key not in self._clients:
            if self._session is None:
                import boto3  # imported lazily so `plan` and the tests' helpers work without network

                self._session = boto3.session.Session()
            from botocore.config import Config

            self._clients[key] = self._session.client(service, region_name=reg,
                                                      config=Config(retries={"max_attempts": 8, "mode": "adaptive"}))
        return self._clients[key]


# ------------------------------------------------------------------------------------------------
# preflight
# ------------------------------------------------------------------------------------------------
def credential_expiry_warning(env: dict[str, str] | None = None, now: dt.datetime | None = None) -> str | None:
    """AWS_CREDENTIAL_EXPIRATION (set by some STS tooling): fail when past, warn when < 30 min left."""
    env = os.environ if env is None else env
    raw = env.get("AWS_CREDENTIAL_EXPIRATION", "").strip()
    if not raw:
        return None
    try:
        exp = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return f"AWS_CREDENTIAL_EXPIRATION={raw!r} is not an ISO timestamp; ignoring it"
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=dt.UTC)
    now = now or dt.datetime.now(dt.UTC)
    left = (exp - now).total_seconds()
    if left <= 0:
        raise BootstrapError(
            f"the AWS credentials expired at {exp.isoformat()} (AWS_CREDENTIAL_EXPIRATION). Renew the "
            "temporary keys in the GitHub secrets (or configure the AWS_ROLE_ARN OIDC role) and re-run; "
            "`up` is safe to re-run."
        )
    if left < 1800:
        return f"the AWS credentials expire in {int(left // 60)} min; `up` needs ~10 min of API calls"
    return None


def preflight(aws: Aws) -> dict[str, str]:
    from botocore.exceptions import ClientError, NoCredentialsError, PartialCredentialsError

    warn = credential_expiry_warning()
    if warn:
        log(f"warning: {warn}")
    try:
        ident = aws.client("sts").get_caller_identity()
    except (NoCredentialsError, PartialCredentialsError) as exc:
        raise BootstrapError(
            "no AWS credentials found. Set AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY (+ AWS_SESSION_TOKEN for "
            "temporary keys) or use the OIDC role (docs/deploy/AWS.md)."
        ) from exc
    except ClientError as exc:
        code = error_code(exc)
        if code in EXPIRED_CODES:
            raise BootstrapError(
                f"the AWS credentials are EXPIRED ({code}). Put fresh temporary keys into the GitHub secrets "
                "(AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN) or set AWS_ROLE_ARN for OIDC, "
                "then re-run the workflow; nothing is left half-created that a re-run does not finish."
            ) from exc
        if code in INVALID_CODES:
            raise BootstrapError(
                f"AWS rejected the credentials ({code}): the access key id / secret / session token do not "
                "match a valid identity (placeholder values, a typo, or a missing AWS_SESSION_TOKEN for "
                "ASIA... keys)."
            ) from exc
        raise BootstrapError(f"sts:GetCallerIdentity failed: {code}: {exc}") from exc
    return {"account": ident["Account"], "arn": ident["Arn"]}


# ------------------------------------------------------------------------------------------------
# pricing and region choice
# ------------------------------------------------------------------------------------------------
def _ondemand_usd(price_item: str) -> float | None:
    doc = json.loads(price_item)
    for term in doc.get("terms", {}).get("OnDemand", {}).values():
        for dim in term.get("priceDimensions", {}).values():
            usd = dim.get("pricePerUnit", {}).get("USD")
            if usd is not None and float(usd) > 0:
                return float(usd)
    return None


def ec2_hourly_price(aws: Aws, region: str, instance_type: str) -> tuple[float, str]:
    """On-demand Linux price per hour from the Pricing API; falls back to the static table."""
    try:
        resp = aws.client("pricing").get_products(
            ServiceCode="AmazonEC2",
            Filters=[
                {"Type": "TERM_MATCH", "Field": "instanceType", "Value": instance_type},
                {"Type": "TERM_MATCH", "Field": "regionCode", "Value": region},
                {"Type": "TERM_MATCH", "Field": "operatingSystem", "Value": "Linux"},
                {"Type": "TERM_MATCH", "Field": "tenancy", "Value": "Shared"},
                {"Type": "TERM_MATCH", "Field": "preInstalledSw", "Value": "NA"},
                {"Type": "TERM_MATCH", "Field": "capacitystatus", "Value": "Used"},
                {"Type": "TERM_MATCH", "Field": "licenseModel", "Value": "No License required"},
            ],
            MaxResults=10,
        )
        for item in resp.get("PriceList", []):
            usd = _ondemand_usd(item)
            if usd:
                return usd, "pricing-api"
    except Exception as exc:  # noqa: BLE001 - any failure falls back to the documented table
        log(f"pricing API unavailable for {instance_type} in {region} ({error_code(exc) or exc}); using list price")
    fallback = FALLBACK_HOURLY.get((region, instance_type))
    if fallback is None:
        raise BootstrapError(f"no price known for {instance_type} in {region}")
    return fallback, "fallback-table"


def gp3_price(aws: Aws, region: str) -> tuple[float, str]:
    try:
        resp = aws.client("pricing").get_products(
            ServiceCode="AmazonEC2",
            Filters=[
                {"Type": "TERM_MATCH", "Field": "productFamily", "Value": "Storage"},
                {"Type": "TERM_MATCH", "Field": "volumeApiName", "Value": "gp3"},
                {"Type": "TERM_MATCH", "Field": "regionCode", "Value": region},
            ],
            MaxResults=10,
        )
        for item in resp.get("PriceList", []):
            usd = _ondemand_usd(item)
            if usd:
                return usd, "pricing-api"
    except Exception as exc:  # noqa: BLE001
        log(f"pricing API unavailable for gp3 in {region} ({error_code(exc) or exc}); using list price")
    return FALLBACK_GP3_GB_MONTH.get(region, 0.08), "fallback-table"


def price_table(aws: Aws, regions: Iterable[str] = PRICE_REGIONS,
                types: Iterable[str] = COMPARE_TYPES) -> dict[tuple[str, str], tuple[float, str]]:
    return {(r, t): ec2_hourly_price(aws, r, t) for r in regions for t in types}


def choose_region(prices: dict[tuple[str, str], tuple[float, str]], instance_type: str,
                  candidates: Iterable[str] = NEAR_TURKIYE) -> str:
    """Cheapest candidate region for the instance type (ties keep the candidate order)."""
    best: tuple[float, str] | None = None
    for region in candidates:
        if (region, instance_type) not in prices:
            continue
        p = prices[(region, instance_type)][0]
        if best is None or p < best[0]:
            best = (p, region)
    if best is None:
        raise BootstrapError(f"no price for {instance_type} in {list(candidates)}")
    return best[1]


def format_price_table(prices: dict[tuple[str, str], tuple[float, str]]) -> str:
    lines = ["region         type        USD/h    USD/month (730 h)  source"]
    for (region, itype), (p, src) in sorted(prices.items()):
        lines.append(f"{region:<14} {itype:<10} {p:>7.4f}  {p * HOURS_PER_MONTH:>10.2f}          {src}")
    return "\n".join(lines)


def estimate_monthly(hourly: float, gp3_gb_month: float, volume_gb: int, running: bool = True,
                     eips: int = 1, alarms: int = 1) -> dict[str, float]:
    compute = hourly * HOURS_PER_MONTH if running else 0.0
    est = {
        "compute": round(compute, 2),
        "ebs_gp3": round(gp3_gb_month * volume_gb, 2),
        "public_ipv4": round(PUBLIC_IPV4_HOURLY * HOURS_PER_MONTH * eips, 2),
        "cloudwatch": round(CW_ALARM_MONTHLY * alarms + CW_CUSTOM_METRIC_MONTHLY * POD_CUSTOM_METRICS, 2),
        "ssm_parameters": 0.0,  # standard tier is free
        "budgets": 0.0,  # the first two action-enabled budgets are free
    }
    est["total"] = round(sum(est.values()), 2)
    return est


# ------------------------------------------------------------------------------------------------
# IAM
# ------------------------------------------------------------------------------------------------
def ec2_trust_policy() -> dict[str, Any]:
    return {"Version": "2012-10-17", "Statement": [
        {"Effect": "Allow", "Principal": {"Service": "ec2.amazonaws.com"}, "Action": "sts:AssumeRole"}]}


def budgets_trust_policy(account: str) -> dict[str, Any]:
    return {"Version": "2012-10-17", "Statement": [{
        "Effect": "Allow", "Principal": {"Service": "budgets.amazonaws.com"}, "Action": "sts:AssumeRole",
        "Condition": {"StringEquals": {"aws:SourceAccount": account}}}]}


def pod_role_policy(account: str, region: str, instance_id: str | None) -> dict[str, Any]:
    """Inline policy of the pod role. Stop/alarm rights name the instance and its alarm explicitly."""
    param = f"arn:aws:ssm:{region}:{account}:parameter{SSM_PREFIX}"
    statements: list[dict[str, Any]] = [
        {"Sid": "ReadOwnParameters", "Effect": "Allow",
         "Action": ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"],
         "Resource": [param, f"{param}/*"]},
        # The pod generates the admin password and app secrets itself and stores them here.
        {"Sid": "WriteGeneratedSecrets", "Effect": "Allow",
         "Action": ["ssm:PutParameter", "ssm:AddTagsToResource"],
         "Resource": [f"{param}/admin_email", f"{param}/admin_password", f"{param}/app/*", f"{param}/ci/*"]},
        {"Sid": "Heartbeat", "Effect": "Allow", "Action": "cloudwatch:PutMetricData", "Resource": "*",
         "Condition": {"StringEquals": {"cloudwatch:namespace": HEARTBEAT_NAMESPACE}}},
    ]
    if instance_id:
        statements.append({"Sid": "StopSelfOnly", "Effect": "Allow", "Action": "ec2:StopInstances",
                           "Resource": f"arn:aws:ec2:{region}:{account}:instance/{instance_id}"})
    statements.append({"Sid": "IdleAlarmToggle", "Effect": "Allow",
                       "Action": ["cloudwatch:DisableAlarmActions", "cloudwatch:EnableAlarmActions"],
                       "Resource": f"arn:aws:cloudwatch:{region}:{account}:alarm:{ALARM_NAME}"})
    return {"Version": "2012-10-17", "Statement": statements}


def _ensure_role(iam: Any, name: str, trust: dict[str, Any], description: str) -> str:
    try:
        role = iam.get_role(RoleName=name)["Role"]
        iam.update_assume_role_policy(RoleName=name, PolicyDocument=json.dumps(trust))
        log(f"IAM role {name} exists")
        return str(role["Arn"])
    except Exception as exc:
        if error_code(exc) != "NoSuchEntity":
            raise
    role = iam.create_role(RoleName=name, AssumeRolePolicyDocument=json.dumps(trust), Description=description,
                           Tags=tags(name), MaxSessionDuration=3600)["Role"]
    log(f"IAM role {name} created")
    return str(role["Arn"])


def _attach_managed(iam: Any, role: str, arns: Iterable[str]) -> None:
    have = {p["PolicyArn"] for p in iam.list_attached_role_policies(RoleName=role)["AttachedPolicies"]}
    for arn in arns:
        if arn not in have:
            iam.attach_role_policy(RoleName=role, PolicyArn=arn)


def ensure_pod_role(aws: Aws, account: str, region: str, instance_id: str | None = None) -> str:
    iam = aws.client("iam")
    _ensure_role(iam, ROLE_NAME, ec2_trust_policy(), "SmartSched pod (SSM, CloudWatch, own parameters, self-stop)")
    _attach_managed(iam, ROLE_NAME, POD_MANAGED_POLICIES)
    iam.put_role_policy(RoleName=ROLE_NAME, PolicyName=POD_POLICY_NAME,
                        PolicyDocument=json.dumps(pod_role_policy(account, region, instance_id)))
    try:
        profile = iam.get_instance_profile(InstanceProfileName=PROFILE_NAME)["InstanceProfile"]
    except Exception as exc:
        if error_code(exc) != "NoSuchEntity":
            raise
        profile = iam.create_instance_profile(InstanceProfileName=PROFILE_NAME,
                                              Tags=tags(PROFILE_NAME))["InstanceProfile"]
        log(f"instance profile {PROFILE_NAME} created")
    if not any(r["RoleName"] == ROLE_NAME for r in profile.get("Roles", [])):
        iam.add_role_to_instance_profile(InstanceProfileName=PROFILE_NAME, RoleName=ROLE_NAME)
    return str(profile["Arn"])


def ensure_budget_role(aws: Aws, account: str) -> str:
    iam = aws.client("iam")
    arn = _ensure_role(iam, BUDGET_ROLE_NAME, budgets_trust_policy(account),
                       "AWS Budgets action: stop the SmartSched pod at 100 % of the monthly budget")
    _attach_managed(iam, BUDGET_ROLE_NAME, [BUDGET_ACTION_MANAGED_POLICY])
    return arn


# ------------------------------------------------------------------------------------------------
# network
# ------------------------------------------------------------------------------------------------
def default_subnet(aws: Aws, instance_type: str) -> tuple[str, str]:
    ec2 = aws.client("ec2")
    vpcs = ec2.describe_vpcs(Filters=[{"Name": "isDefault", "Values": ["true"]}])["Vpcs"]
    if not vpcs:
        raise BootstrapError(f"no default VPC in {aws.region}; create one with `aws ec2 create-default-vpc` "
                             "(free) and re-run")
    vpc_id = vpcs[0]["VpcId"]
    offered = {o["Location"] for o in ec2.describe_instance_type_offerings(
        LocationType="availability-zone", Filters=[{"Name": "instance-type", "Values": [instance_type]}])
        ["InstanceTypeOfferings"]}
    subnets = ec2.describe_subnets(Filters=[{"Name": "vpc-id", "Values": [vpc_id]},
                                            {"Name": "default-for-az", "Values": ["true"]}])["Subnets"]
    usable = sorted((s for s in subnets if s["AvailabilityZone"] in offered), key=lambda s: s["AvailabilityZone"])
    if not usable:
        raise BootstrapError(f"{instance_type} is not offered in any default subnet AZ of {aws.region}")
    return vpc_id, usable[0]["SubnetId"]


def desired_ingress(ssh_cidr: str | None) -> list[dict[str, Any]]:
    rules = []
    for port, desc in ((80, "HTTP (ACME challenge + redirect)"), (443, "HTTPS panel")):
        rules.append({"IpProtocol": "tcp", "FromPort": port, "ToPort": port,
                      "IpRanges": [{"CidrIp": "0.0.0.0/0", "Description": desc}],
                      "Ipv6Ranges": [{"CidrIpv6": "::/0", "Description": desc}]})
    if ssh_cidr:
        rules.append({"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22,
                      "IpRanges": [{"CidrIp": ssh_cidr, "Description": "SSH (prefer SSM Session Manager)"}]})
    return rules


def _rule_keys(perms: Iterable[dict[str, Any]]) -> set[tuple[str, int, int, str]]:
    keys = set()
    for p in perms:
        for r in p.get("IpRanges", []):
            keys.add((p["IpProtocol"], p.get("FromPort", -1), p.get("ToPort", -1), r["CidrIp"]))
        for r in p.get("Ipv6Ranges", []):
            keys.add((p["IpProtocol"], p.get("FromPort", -1), p.get("ToPort", -1), r["CidrIpv6"]))
    return keys


def _perms_from_keys(keys: Iterable[tuple[str, int, int, str]],
                     descriptions: dict[tuple[str, int, int, str], str] | None = None) -> list[dict[str, Any]]:
    """One IpPermission per (protocol, port range), IPv4 and IPv6 CIDRs merged (no duplicates)."""
    grouped: dict[tuple[str, int, int], dict[str, Any]] = {}
    for key in sorted(keys):
        proto, lo, hi, cidr = key
        perm = grouped.setdefault((proto, lo, hi), {"IpProtocol": proto, "FromPort": lo, "ToPort": hi})
        rng: dict[str, str] = {"CidrIpv6": cidr} if ":" in cidr else {"CidrIp": cidr}
        if descriptions and key in descriptions:
            rng["Description"] = descriptions[key]
        perm.setdefault("Ipv6Ranges" if ":" in cidr else "IpRanges", []).append(rng)
    return list(grouped.values())


def ensure_security_group(aws: Aws, vpc_id: str, ssh_cidr: str | None) -> str:
    ec2 = aws.client("ec2")
    found = ec2.describe_security_groups(Filters=[*tag_filter(SG_NAME), {"Name": "vpc-id", "Values": [vpc_id]}])
    groups = found["SecurityGroups"]
    if groups:
        sg = groups[0]
        sg_id = sg["GroupId"]
        current = _rule_keys(sg.get("IpPermissions", []))
    else:
        sg_id = ec2.create_security_group(
            GroupName=SG_NAME, Description="SmartSched pod: 80/443 public, 22 only from --ssh-cidr", VpcId=vpc_id,
            TagSpecifications=[{"ResourceType": "security-group", "Tags": tags(SG_NAME)}])["GroupId"]
        log(f"security group {sg_id} created")
        current = set()
    want = _rule_keys(desired_ingress(ssh_cidr))
    add, remove = want - current, current - want
    if remove:
        ec2.revoke_security_group_ingress(GroupId=sg_id, IpPermissions=_perms_from_keys(remove))
        log(f"security group {sg_id}: revoked {sorted(remove)}")
    if add:
        descs = {}
        for perm in desired_ingress(ssh_cidr):
            for r in perm.get("IpRanges", []):
                descs[(perm["IpProtocol"], perm["FromPort"], perm["ToPort"], r["CidrIp"])] = r["Description"]
            for r in perm.get("Ipv6Ranges", []):
                descs[(perm["IpProtocol"], perm["FromPort"], perm["ToPort"], r["CidrIpv6"])] = r["Description"]
        ec2.authorize_security_group_ingress(GroupId=sg_id, IpPermissions=_perms_from_keys(add, descs))
    return str(sg_id)


def ensure_eip(aws: Aws, instance_id: str | None = None) -> tuple[str, str]:
    """Reuse the tagged EIP; release extra unassociated tagged EIPs so none is left orphaned."""
    ec2 = aws.client("ec2")
    addrs = mine(ec2.describe_addresses(Filters=tag_filter())["Addresses"])
    keep = None
    for a in addrs:
        if instance_id and a.get("InstanceId") == instance_id:
            keep = a
    if keep is None and addrs:
        keep = min(addrs, key=lambda a: (a.get("AssociationId") is not None, a["AllocationId"]))
    for a in addrs:
        if keep is not None and a["AllocationId"] == keep["AllocationId"]:
            continue
        if a.get("AssociationId"):
            log(f"warning: extra tagged EIP {a['PublicIp']} is associated elsewhere; leaving it (run `down`)")
            continue
        ec2.release_address(AllocationId=a["AllocationId"])
        log(f"released orphaned EIP {a['PublicIp']}")
    if keep is None:
        keep = ec2.allocate_address(Domain="vpc", TagSpecifications=[{"ResourceType": "elastic-ip",
                                                                       "Tags": tags(EIP_NAME)}])
        log(f"allocated EIP {keep['PublicIp']}")
    return str(keep["AllocationId"]), str(keep["PublicIp"])


# ------------------------------------------------------------------------------------------------
# instance
# ------------------------------------------------------------------------------------------------
def resolve_ami(aws: Aws, arch: str) -> tuple[str, str]:
    name = f"/aws/service/canonical/ubuntu/server/24.04/stable/current/{arch}/hvm/ebs-gp3/ami-id"
    ami = aws.client("ssm").get_parameter(Name=name)["Parameter"]["Value"]
    image = aws.client("ec2").describe_images(ImageIds=[ami])["Images"][0]
    return str(ami), str(image.get("RootDeviceName", "/dev/sda1"))


def find_instances(aws: Aws, region: str | None = None) -> list[dict[str, Any]]:
    ec2 = aws.client("ec2", region)
    resp = ec2.describe_instances(Filters=[*tag_filter(), {"Name": "instance-state-name",
                                                          "Values": ["pending", "running", "stopping", "stopped"]}])
    return mine(i for r in resp["Reservations"] for i in r["Instances"])


def render_user_data(s: Settings, domain: str, template: Path | None = None) -> str:
    text = (template or HERE / "user-data.sh.tmpl").read_text(encoding="utf-8")
    values = {
        "REGION": s.region, "PANEL_DOMAIN": domain, "ADMIN_EMAIL": s.admin_email, "ACME_EMAIL": s.acme_email,
        "REPO": s.repo, "DEPLOY_BRANCH": s.deploy_branch, "CI_BRANCHES": ",".join(s.ci_branches),
        "SSM_PREFIX": SSM_PREFIX, "IDLE_ALARM": ALARM_NAME, "IDLE_MINUTES": str(s.idle_minutes),
        "IDLE_CPU": str(s.idle_cpu_percent), "DOCKER_VERSION": s.docker_version,
    }
    for k, v in values.items():
        text = text.replace(f"@@{k}@@", shlex.quote(v))
    if "@@" in text:
        raise BootstrapError("unrendered @@placeholder@@ left in user-data")
    if len(text.encode()) > 16 * 1024:
        raise BootstrapError("user-data exceeds the 16 KB EC2 limit")
    return text


def launch_instance(aws: Aws, s: Settings, subnet_id: str, sg_id: str, user_data: str,
                    sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    ec2 = aws.client("ec2")
    ami, root = resolve_ami(aws, arch_for(s.instance_type))
    params: dict[str, Any] = {
        "ImageId": ami, "InstanceType": s.instance_type, "MinCount": 1, "MaxCount": 1,
        "SubnetId": subnet_id, "SecurityGroupIds": [sg_id],
        "IamInstanceProfile": {"Name": PROFILE_NAME},
        "UserData": user_data,
        "BlockDeviceMappings": [{"DeviceName": root, "Ebs": {
            "VolumeSize": s.volume_gb, "VolumeType": "gp3", "DeleteOnTermination": True, "Encrypted": True}}],
        # IMDSv2 only; hop limit 1 keeps the role credentials away from CI containers on docker bridges.
        "MetadataOptions": {"HttpTokens": "required", "HttpPutResponseHopLimit": 1, "HttpEndpoint": "enabled"},
        "InstanceInitiatedShutdownBehavior": "stop",
        "TagSpecifications": [
            {"ResourceType": "instance", "Tags": tags(INSTANCE_NAME)},
            {"ResourceType": "volume", "Tags": tags(f"{INSTANCE_NAME}-root")},
            {"ResourceType": "network-interface", "Tags": tags(f"{INSTANCE_NAME}-eni")},
        ],
    }
    if s.instance_type.startswith("t"):
        params["CreditSpecification"] = {"CpuCredits": s.cpu_credits}
    for attempt in range(12):  # a fresh instance profile takes a few seconds to propagate
        try:
            inst = ec2.run_instances(**params)["Instances"][0]
            log(f"launched {inst['InstanceId']} ({s.instance_type}, {ami})")
            return dict(inst)
        except Exception as exc:
            if error_code(exc) == "InvalidParameterValue" and "iamInstanceProfile" in str(exc) and attempt < 11:
                sleep(5)
                continue
            raise
    raise BootstrapError("run_instances kept failing")  # pragma: no cover


def instance_state(aws: Aws, instance_id: str) -> str:
    try:
        resp = aws.client("ec2").describe_instances(InstanceIds=[instance_id])
    except Exception as exc:
        if error_code(exc) == "InvalidInstanceID.NotFound":  # eventual consistency right after RunInstances
            return "pending"
        raise
    return str(resp["Reservations"][0]["Instances"][0]["State"]["Name"])


def associate_eip(aws: Aws, alloc_id: str, instance_id: str) -> None:
    ec2 = aws.client("ec2")
    addr = ec2.describe_addresses(AllocationIds=[alloc_id])["Addresses"][0]
    if addr.get("InstanceId") == instance_id:
        return
    ec2.associate_address(AllocationId=alloc_id, InstanceId=instance_id, AllowReassociation=True)
    log(f"EIP {addr['PublicIp']} -> {instance_id}")


# ------------------------------------------------------------------------------------------------
# CloudWatch idle stop
# ------------------------------------------------------------------------------------------------
def idle_alarm_params(region: str, instance_id: str, minutes: int = 60, cpu: float = 5.0) -> dict[str, Any]:
    periods = max(1, minutes // 5)
    return {
        "AlarmName": ALARM_NAME,
        "AlarmDescription": (f"Stop the SmartSched pod when CPU < {cpu}% for {minutes} min. Pod CI disables this "
                             "alarm's actions while a CI job runs (no stop mid-job) and re-enables them after."),
        "Namespace": "AWS/EC2", "MetricName": "CPUUtilization",
        "Dimensions": [{"Name": "InstanceId", "Value": instance_id}],
        "Statistic": "Average", "Period": 300, "EvaluationPeriods": periods, "DatapointsToAlarm": periods,
        "Threshold": cpu, "ComparisonOperator": "LessThanThreshold",
        "TreatMissingData": "missing",  # a stopped instance sends nothing: keep the state, no flapping
        "ActionsEnabled": True,
        "AlarmActions": [f"arn:aws:automate:{region}:ec2:stop"],
        "Tags": tags(ALARM_NAME),
    }


def ensure_idle_alarm(aws: Aws, instance_id: str, s: Settings) -> None:
    aws.client("cloudwatch").put_metric_alarm(**idle_alarm_params(s.region, instance_id, s.idle_minutes,
                                                                  s.idle_cpu_percent))
    log(f"alarm {ALARM_NAME} set (CPU < {s.idle_cpu_percent}% for {s.idle_minutes} min -> stop)")


# ------------------------------------------------------------------------------------------------
# Budgets
# ------------------------------------------------------------------------------------------------
def budget_definition(amount: float) -> dict[str, Any]:
    return {"BudgetName": BUDGET_NAME, "BudgetType": "COST", "TimeUnit": "MONTHLY",
            "BudgetLimit": {"Amount": f"{amount:.2f}", "Unit": "USD"}}


def budget_notifications() -> list[dict[str, Any]]:
    return [{"NotificationType": kind, "ComparisonOperator": "GREATER_THAN", "Threshold": pct,
             "ThresholdType": "PERCENTAGE"} for kind, pct in BUDGET_ALERTS]


def ensure_budget(aws: Aws, account: str, s: Settings) -> None:
    b = aws.client("budgets")
    subscriber = [{"SubscriptionType": "EMAIL", "Address": s.alert_email}]
    try:
        cur = b.describe_budget(AccountId=account, BudgetName=BUDGET_NAME)["Budget"]
    except Exception as exc:
        if error_code(exc) != "NotFoundException":
            raise
        b.create_budget(AccountId=account, Budget=budget_definition(s.budget_usd),
                        NotificationsWithSubscribers=[{"Notification": n, "Subscribers": subscriber}
                                                      for n in budget_notifications()],
                        ResourceTags=[{"Key": TAG_KEY, "Value": TAG_VALUE}])
        log(f"budget {BUDGET_NAME} created (${s.budget_usd:.0f}/month, alerts to {s.alert_email})")
        return
    if float(cur["BudgetLimit"]["Amount"]) != float(s.budget_usd):
        b.update_budget(AccountId=account, NewBudget=budget_definition(s.budget_usd))
        log(f"budget {BUDGET_NAME} limit -> ${s.budget_usd:.0f}")
    have = b.describe_notifications_for_budget(AccountId=account, BudgetName=BUDGET_NAME)["Notifications"]
    have_keys = {(n["NotificationType"], float(n["Threshold"])) for n in have}
    for n in budget_notifications():
        key = (n["NotificationType"], float(n["Threshold"]))
        if key not in have_keys:
            b.create_notification(AccountId=account, BudgetName=BUDGET_NAME, Notification=n, Subscribers=subscriber)
            continue
        subs = b.describe_subscribers_for_notification(AccountId=account, BudgetName=BUDGET_NAME,
                                                       Notification=n)["Subscribers"]
        if not any(x["Address"] == s.alert_email for x in subs):
            b.create_subscriber(AccountId=account, BudgetName=BUDGET_NAME, Notification=n, Subscriber=subscriber[0])
    log(f"budget {BUDGET_NAME} ok")


def budget_action_definition(region: str, instance_id: str) -> dict[str, Any]:
    return {"SsmActionDefinition": {"ActionSubType": "STOP_EC2_INSTANCES", "Region": region,
                                    "InstanceIds": [instance_id]}}


def ensure_budget_action(aws: Aws, account: str, s: Settings, role_arn: str, instance_id: str) -> str:
    b = aws.client("budgets")
    want = budget_action_definition(s.region, instance_id)
    threshold = {"ActionThresholdValue": 100.0, "ActionThresholdType": "PERCENTAGE"}
    subscribers = [{"SubscriptionType": "EMAIL", "Address": s.alert_email}]
    actions = b.describe_budget_actions_for_budget(AccountId=account, BudgetName=BUDGET_NAME)["Actions"]
    for a in actions:
        ssm_def = a.get("Definition", {}).get("SsmActionDefinition", {})
        if a.get("ActionType") == "RUN_SSM_DOCUMENTS" and ssm_def.get("ActionSubType") == "STOP_EC2_INSTANCES":
            if ssm_def.get("InstanceIds") != [instance_id] or ssm_def.get("Region") != s.region \
                    or a.get("ExecutionRoleArn") != role_arn:
                b.update_budget_action(AccountId=account, BudgetName=BUDGET_NAME, ActionId=a["ActionId"],
                                       NotificationType="ACTUAL", ActionThreshold=threshold, Definition=want,
                                       ExecutionRoleArn=role_arn, ApprovalModel="AUTOMATIC", Subscribers=subscribers)
                log(f"budget action {a['ActionId']} now stops {instance_id}")
            return str(a["ActionId"])
    for attempt in range(6):  # the new budget-action role needs a few seconds before Budgets can assume it
        try:
            resp = b.create_budget_action(
                AccountId=account, BudgetName=BUDGET_NAME, NotificationType="ACTUAL", ActionType="RUN_SSM_DOCUMENTS",
                ActionThreshold=threshold, Definition=want, ExecutionRoleArn=role_arn, ApprovalModel="AUTOMATIC",
                Subscribers=subscribers, ResourceTags=[{"Key": TAG_KEY, "Value": TAG_VALUE},
                                                       {"Key": POD_TAG_KEY, "Value": POD.name}])
            log(f"budget action {resp['ActionId']} created: stop {instance_id} at 100 % actual")
            return str(resp["ActionId"])
        except Exception as exc:
            if error_code(exc) in ("AccessDeniedException", "InvalidParameterException") and attempt < 5:
                time.sleep(10)
                continue
            raise
    raise BootstrapError("could not create the budget action")  # pragma: no cover


# ------------------------------------------------------------------------------------------------
# SSM parameters
# ------------------------------------------------------------------------------------------------
def put_parameter(aws: Aws, name: str, value: str, secure: bool = False) -> None:
    ssm = aws.client("ssm")
    kind = "SecureString" if secure else "String"
    try:
        ssm.put_parameter(Name=name, Value=value, Type=kind, Tags=[{"Key": TAG_KEY, "Value": TAG_VALUE}])
    except Exception as exc:
        if error_code(exc) != "ParameterAlreadyExists":
            raise
        ssm.put_parameter(Name=name, Value=value, Type=kind, Overwrite=True)


def list_parameters(aws: Aws, region: str | None = None) -> list[str]:
    ssm = aws.client("ssm", region)
    names: list[str] = []
    token = None
    while True:
        kw: dict[str, Any] = {"Path": SSM_PREFIX, "Recursive": True, "WithDecryption": False, "MaxResults": 10}
        if token:
            kw["NextToken"] = token
        resp = ssm.get_parameters_by_path(**kw)
        names += [p["Name"] for p in resp.get("Parameters", [])]
        token = resp.get("NextToken")
        if not token:
            return sorted(names)


# ------------------------------------------------------------------------------------------------
# deploy-time settings: SSM {prefix}/bootstrap/<KEY> -> the pod's deploy.sh environment ->
# smartsched/deploy/seed/bootstrap_settings.py (written into the database once; the admin panel wins later)
# ------------------------------------------------------------------------------------------------
#: flag dest -> variable (non-secret values)
BOOTSTRAP_FLAGS = {"org_name": "ORG_NAME", "ai_provider": "AI_PROVIDER", "ai_base_url": "AI_BASE_URL",
                   "smtp_host": "SMTP_HOST", "smtp_port": "SMTP_PORT", "smtp_security": "SMTP_SECURITY",
                   "smtp_user": "SMTP_USERNAME", "smtp_from": "SMTP_FROM", "smtp_from_name": "SMTP_FROM_NAME",
                   "security_contact": "SECURITY_CONTACT"}
#: taken from the caller's environment only (secrets never on a command line; client ids next to their secrets)
BOOTSTRAP_ENV = ("AI_API_KEY", "SMTP_PASSWORD", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "MICROSOFT_CLIENT_ID",
                 "MICROSOFT_CLIENT_SECRET", "MICROSOFT_TENANT")
BOOTSTRAP_SECRETS = frozenset({"AI_API_KEY", "SMTP_PASSWORD", "GOOGLE_CLIENT_SECRET", "MICROSOFT_CLIENT_SECRET"})
BOOTSTRAP_KEYS = (*BOOTSTRAP_FLAGS.values(), *BOOTSTRAP_ENV, "OBSERVABILITY")
SEED_TOOL = HERE.parent.parent / "smartsched/deploy/seed/bootstrap_settings.py"


def _check_with_seed_tool(values: dict[str, str]) -> None:
    """The deploy tool's own input checks (stdlib only), so a typo fails here and not on the pod 20 minutes later."""
    if not SEED_TOOL.is_file():
        return
    import importlib.util

    spec = importlib.util.spec_from_file_location("smartsched_bootstrap_settings", SEED_TOOL)
    if spec is None or spec.loader is None:
        return
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    try:
        mod.collect(values)
    except mod.BootstrapError as exc:
        raise BootstrapError(f"deploy-time settings: {exc}") from exc


def bootstrap_values(a: argparse.Namespace, environ: dict[str, str] | None = None) -> dict[str, tuple[str, bool]]:
    """``{KEY: (value, secret)}`` from the flags and the environment; refused input raises BootstrapError."""
    env: Mapping[str, str] = os.environ if environ is None else environ
    out: dict[str, tuple[str, bool]] = {}
    for dest, key in BOOTSTRAP_FLAGS.items():
        value = str(getattr(a, dest, None) or "").strip()
        if value:
            out[key] = (value, False)
    for key in BOOTSTRAP_ENV:
        value = str(env.get(key) or "").strip()
        if value:
            out[key] = (value, key in BOOTSTRAP_SECRETS)
    if getattr(a, "observability", None) is not None:
        out["OBSERVABILITY"] = ("1" if a.observability else "0", False)
    _check_with_seed_tool({k: v for k, (v, _) in out.items()})
    return out


def store_bootstrap(aws: Aws, values: dict[str, tuple[str, bool]]) -> list[str]:
    """Write the values to SSM {prefix}/bootstrap/<KEY> (SecureString for secrets); returns the names."""
    names = []
    for key, (value, secure) in values.items():
        name = f"{SSM_PREFIX}/bootstrap/{key}"
        put_parameter(aws, name, value, secure=secure)
        names.append(name)
    if names:
        log(f"deploy-time settings stored in SSM: {', '.join(k for k in values)} (values not shown)")
    return names


def parameter_names() -> dict[str, str]:
    return {
        "panel_url": f"{SSM_PREFIX}/panel_url",
        "admin_email": f"{SSM_PREFIX}/admin_email",
        "admin_password": f"{SSM_PREFIX}/admin_password",
        "github_token": f"{SSM_PREFIX}/github_token",
        "ci_basic_auth": f"{SSM_PREFIX}/ci/basic_auth",
        "app_secrets": f"{SSM_PREFIX}/app/*",
    }


# ------------------------------------------------------------------------------------------------
# commands
# ------------------------------------------------------------------------------------------------
@dataclass
class UpResult:
    region: str
    account: str
    instance_id: str
    public_ip: str
    panel_url: str
    admin_email: str
    estimate: dict[str, float]
    parameters: dict[str, str] = field(default_factory=parameter_names)
    #: SSM names of the deploy-time settings written by this run (never their values)
    bootstrap_parameters: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {**self.__dict__, "read_admin_password": read_password_hint(self.region)}


def read_password_hint(region: str) -> str:
    return (f"aws ssm get-parameter --region {region} --name {SSM_PREFIX}/admin_password --with-decryption "
            "--query Parameter.Value --output text")


def cmd_up(aws: Aws, s: Settings, account: str, sleep: Callable[[float], None] = time.sleep) -> UpResult:
    pod_profile = ensure_pod_role(aws, account, s.region)
    log(f"instance profile {pod_profile}")
    vpc_id, subnet_id = default_subnet(aws, s.instance_type)
    sg_id = ensure_security_group(aws, vpc_id, s.ssh_cidr)
    # before the instance boots: pod-bootstrap.sh reads them for the first deploy
    boot_names = store_bootstrap(aws, {k: (v, sec) for k, v, sec in s.bootstrap}) if s.bootstrap else []

    existing = find_instances(aws)
    if len(existing) > 1:
        raise BootstrapError(f"{len(existing)} tagged instances found ({[i['InstanceId'] for i in existing]}); "
                             "run `down` or terminate the extras first")
    inst = existing[0] if existing else None
    alloc_id, public_ip = ensure_eip(aws, inst["InstanceId"] if inst else None)
    domain = panel_domain(public_ip)
    if inst is None:
        inst = launch_instance(aws, s, subnet_id, sg_id, render_user_data(s, domain), sleep=sleep)
    else:
        log(f"instance {inst['InstanceId']} exists ({inst['State']['Name']}, {inst['InstanceType']})")
        if boot_names:
            log("deploy-time settings: the running pod writes them at its next pod CI deploy, once per group; "
                "a group already set in the admin panel is kept")
        if inst["InstanceType"] != s.instance_type:
            log(f"warning: running type {inst['InstanceType']} != requested {s.instance_type}; `down` + `up` to change")
        if inst["State"]["Name"] in ("stopped", "stopping"):
            wait_for(lambda: instance_state(aws, inst["InstanceId"]) == "stopped", "instance stopped", sleep=sleep)
            aws.client("ec2").start_instances(InstanceIds=[inst["InstanceId"]])
            log(f"started {inst['InstanceId']}")
    iid = inst["InstanceId"]
    wait_for(lambda: instance_state(aws, iid) == "running", f"{iid} running", sleep=sleep)
    associate_eip(aws, alloc_id, iid)
    ensure_pod_role(aws, account, s.region, instance_id=iid)  # StopInstances on itself only
    ensure_idle_alarm(aws, iid, s)
    ensure_budget(aws, account, s)
    if s.budget_action:
        ensure_budget_action(aws, account, s, ensure_budget_role(aws, account), iid)
    url = f"https://{domain}"
    put_parameter(aws, f"{SSM_PREFIX}/panel_url", url)
    hourly, _ = ec2_hourly_price(aws, s.region, s.instance_type)
    gp3, _ = gp3_price(aws, s.region)
    return UpResult(region=s.region, account=account, instance_id=iid, public_ip=public_ip, panel_url=url,
                    admin_email=s.admin_email, estimate=estimate_monthly(hourly, gp3, s.volume_gb),
                    bootstrap_parameters=boot_names)


def orphans(aws: Aws, region: str | None = None) -> dict[str, list[str]]:
    ec2 = aws.client("ec2", region)
    vols = mine(ec2.describe_volumes(Filters=[*tag_filter(), {"Name": "status", "Values": ["available"]}])["Volumes"])
    addrs = mine(ec2.describe_addresses(Filters=tag_filter())["Addresses"])
    return {"volumes": [v["VolumeId"] for v in vols],
            "eips": [a["PublicIp"] for a in addrs if not a.get("AssociationId")]}


def cmd_status(aws: Aws, s: Settings, account: str) -> dict[str, Any]:
    out: dict[str, Any] = {"account": account, "region": s.region, "parameters": parameter_names()}
    insts = find_instances(aws)
    hourly, src = ec2_hourly_price(aws, s.region, insts[0]["InstanceType"] if insts else s.instance_type)
    gp3, _ = gp3_price(aws, s.region)
    out["instances"] = [{"id": i["InstanceId"], "type": i["InstanceType"], "state": i["State"]["Name"],
                         "public_ip": i.get("PublicIpAddress"), "launched": str(i.get("LaunchTime"))} for i in insts]
    addrs = mine(aws.client("ec2").describe_addresses(Filters=tag_filter())["Addresses"])
    out["eips"] = [{"ip": a["PublicIp"], "instance": a.get("InstanceId")} for a in addrs]
    if addrs:
        out["panel_url"] = f"https://{panel_domain(addrs[0]['PublicIp'])}"
    alarms = aws.client("cloudwatch").describe_alarms(AlarmNames=[ALARM_NAME])["MetricAlarms"]
    out["idle_alarm"] = ({"state": alarms[0]["StateValue"], "actions_enabled": alarms[0]["ActionsEnabled"]}
                         if alarms else None)
    try:
        b = aws.client("budgets").describe_budget(AccountId=account, BudgetName=BUDGET_NAME)["Budget"]
        spend = b.get("CalculatedSpend", {})
        out["budget"] = {"limit": b["BudgetLimit"]["Amount"],
                         "actual": spend.get("ActualSpend", {}).get("Amount"),
                         "forecast": spend.get("ForecastedSpend", {}).get("Amount")}
    except Exception as exc:
        if error_code(exc) != "NotFoundException":
            raise
        out["budget"] = None
    running = any(i["State"]["Name"] in ("pending", "running") for i in insts)
    vol_gb = s.volume_gb if insts else 0
    out["estimated_monthly_usd"] = {
        "current_state": estimate_monthly(hourly, gp3, vol_gb, running=running, eips=len(addrs),
                                          alarms=1 if alarms else 0),
        "if_running_24x7": estimate_monthly(hourly, gp3, s.volume_gb, running=True, eips=max(1, len(addrs))),
        "price_source": src,
    }
    out["orphans"] = orphans(aws)
    others: dict[str, Any] = {}
    for region in PRICE_REGIONS:
        if region != s.region:
            try:
                found = find_instances(aws, region)
            except Exception as exc:  # noqa: BLE001 - opt-in regions (eu-south-1) answer AuthFailure when not enabled
                others[region] = f"not checked ({error_code(exc) or type(exc).__name__}; region not enabled?)"
                continue
            if found:
                others[region] = [i["InstanceId"] for i in found]
    out["tagged_instances_in_other_regions"] = others
    return out


# Console lines worth showing: our boot scripts' prefixes and cloud-init failures. Everything else (kernel,
# apt, docker build output) is dropped, and anything that looks like a credential is redacted, because the
# result lands in GitHub Actions logs.
LOG_KEEP = re.compile(r"\[(user-data|pod-bootstrap|pod-ci|deploy)\]|cloud-init.*(error|fail|finished)"
                      r"|Traceback|ERROR|error:", re.I)
LOG_REDACT = re.compile(
    r"(?i)(password|passwd|secret|token|api[_-]?key|authorization|basic_auth)(\S*\s*[:=]\s*|\s+)\S+"
    r"|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|sk-ant-[A-Za-z0-9_-]{10,}")


def filter_console(text: str, limit: int = 200) -> list[str]:
    keep = [line.rstrip() for line in text.splitlines() if LOG_KEEP.search(line)]
    return [LOG_REDACT.sub(lambda m: (m.group(1) + " [redacted]") if m.group(1) else "[redacted]", line)
            for line in keep[-limit:]]


# The newest finished pod CI run, every failed or errored gate first (state from /var/lib/smartsched-ci/ci.sqlite3,
# opened read-only): an e2e-real shard's failing titles and summary, then each failure's Error / Expected / Received /
# locator / spec lines; any other gate the last FAILED_GATE_TAIL lines of its log (pytest / ruff / mypy summaries,
# "[pod-ci] TIMEOUT after N s"). Each gate gets a fair share of the block's character budget, so one shard can never
# crowd out the others. Only then the Playwright error-context.md excerpts that run kept (gates/e2e-real.sh ->
# logs/<run>/artifacts): at most 3 files per gate, 10 lines each, within what is left. The excerpts are redacted ON
# THE POD: secrets, e-mail addresses, phone numbers, runs of capitalised words (what a person's name looks like) and
# every label/text of the page snapshot (only roles and [attributes] stay); pod_runtime applies LOG_REDACT once more.
# argv: the pod CI state directory, the tail length.
FAILED_GATE_TAIL = 25
POD_FAILED_GATES_PY = r"""
import glob, os, re, sqlite3, sys
state = sys.argv[1] if len(sys.argv) > 1 else "/var/lib/smartsched-ci"
tail = int(sys.argv[2]) if len(sys.argv) > 2 else 25
db_path = os.path.join(state, "ci.sqlite3")
if not os.path.exists(db_path):
    sys.exit(print("pod-ci: no state database"))
db = sqlite3.connect("file:" + db_path + "?mode=ro", uri=True)
# the newest run that really ran (a superseded run has no gates to show)
run = db.execute("SELECT id, branch, sha, state FROM runs WHERE finished_at IS NOT NULL AND state != 'superseded'"
                 " ORDER BY finished_at DESC, id DESC LIMIT 1").fetchone()
if run is None:
    sys.exit(print("pod-ci: no finished run"))
print(f"==== newest finished run #{run[0]} {run[1]}@{run[2][:8]}: {run[3]}")
steps = db.execute("SELECT name, state, exit_code, log_path FROM steps WHERE run_id = ?"
                   " AND state IN ('failure', 'error') ORDER BY seq", (run[0],)).fetchall()
if not steps:
    print("no failed gates")
BUDGET = 11500  # characters of this whole block (SSM keeps ~24 000 of the diagnostics)
used = 0
# part 1: every failed gate gets its share first (titles + summary, then the failure details / the log tail)
# (the watchdog never blocks and says little; a page outline without its texts says less than an error, so the
# outlines only get what is left)
WATCHDOG_CAP = 600
real = [s for s in steps if s[0] != "watchdog"]
gate_cap = max(1200, (BUDGET - WATCHDOG_CAP * (len(steps) - len(real))) // max(1, len(real)))
TITLE = re.compile("^\\s+(✘|x)\\s+\\d+ ")
SUMMARY = re.compile(r"^\s+\d+ (failed|flaky|passed|skipped|did not run|interrupted)\b")
HEADER = re.compile(r"^\s+\d+\) \[")
DETAIL = re.compile(r"Error|rror:|expect\(|Expected|Received|Timeout|timed out|waiting for|[Ll]ocator"
                    r"|at .*spec\.ts|> \d+ \|")


def e2e_lines(lines):
    titles = [ln for ln in lines if TITLE.match(ln) and "(retry" not in ln]
    picked = titles[:10] + [ln for ln in lines if SUMMARY.match(ln) or "TIMEOUT after" in ln]
    details = []
    for i, ln in enumerate(lines):
        if HEADER.match(ln) and "retry" not in ln:
            details.append(ln)
            shown = 0
            for nxt in lines[i + 1:i + 60]:
                if HEADER.match(nxt) or shown >= 5:
                    break
                if DETAIL.search(nxt):
                    details.append("      " + nxt.strip())
                    shown += 1
    # (25 lines, the size of other gates' log tail, ended after the third of six failures: run #274)
    return (picked + details)[:80] if (picked or details) else lines[-tail:]


# pytest and vitest: the names of the failed tests and the totals come first. The end of a pytest log is its list of the
# slowest tests, which used to fill a gate's share before the first failed test was printed (run #261)
ANSI = re.compile("\x1b\\[[0-9;]*m")
UNIT_FAIL = re.compile(r"^(FAILED|ERROR) tests/|^\s*FAIL\s+\S")
UNIT_TOTAL = re.compile(r"^=*\s*\d+ (failed|passed)\b.* in [\d.]+s|^\s*(Test Files|Tests)\s+\d+ ")
UNIT_WHY = re.compile(r"^E   +\S|^\s*(AssertionError|TypeError|ReferenceError|TestingLibraryElementError|Error): ")
SLOW = re.compile(r"^=+ slowest|^[\d.]+s (setup|call|teardown) |^\(\d+ durations")


def unit_lines(lines):
    lines = [ANSI.sub("", ln) for ln in lines]
    failed = list(dict.fromkeys(ln.strip() for ln in lines if UNIT_FAIL.match(ln)))
    if not failed:
        return [ln for ln in lines if not SLOW.match(ln)][-tail:]
    # (without pytest's "E": "E KeyError" would be redacted as a name)
    why = list(dict.fromkeys(re.sub(r"^E\s+", "", ln).strip()[:160] for ln in lines if UNIT_WHY.match(ln)))
    more = [f"... {len(failed) - 15} more failed tests"] if len(failed) > 15 else []
    return failed[:15] + more + [ln.strip() for ln in lines if UNIT_TOTAL.match(ln) or "TIMEOUT after" in ln][-3:] + [
        redact(ln, False) for ln in why[:6]]


# redaction of everything taken from the app (backend errors, error-context.md), done here on the pod
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
PHONE = re.compile(r"(?<![\w:.-])\+?\d[\d ()/-]{7,}\d(?![\w:.-])")
HEADINGS = {"# Test info", "# Error details", "# Page snapshot", "# Test source"}
SECRET = re.compile(r"(?i)(password|passwd|secret|token|api[_-]?key|authorization|basic_auth)(\S*\s*[:=]\s*|\s+)\S+")
QUOTED = re.compile(r"\"[^\"]*\"|'[^']*'")
# two or more capitalised words in a row (Turkish letters included): what a person's name looks like
CAP = "[A-ZÇĞİÖŞÜ][\\w.'-]*"
NAME = re.compile(r"\b" + CAP + r"(\s+" + CAP + r")+")
ARIA = re.compile(r"^(\s*-\s+)(/?[\w-]+)(.*)$")


BACKEND_CAUSE = re.compile(r"\" 5\d\d |held by: |"
                           r"^\s*[A-Za-z_][\w.]*(?:Error|Exception|Timeout|NotFound|Closed)\b(?::|$)")


def redact(line, snapshot):
    line = SECRET.sub(lambda m: m.group(1) + " [redacted]", line)
    line = EMAIL.sub("[email]", line)
    line = PHONE.sub(lambda m: m.group(0) if re.match(r"\d{4}-\d\d-\d\d", m.group(0))
                     or sum(c.isdigit() for c in m.group(0)) < 10 else "[phone]", line)
    if snapshot:
        m = ARIA.match(line)
        if not m:
            return "  [redacted]"
        rest = m.group(3)
        # only Playwright's own attributes ([ref=e12] [level=1] [checked] ...), never text in brackets
        attrs = " ".join(re.findall(r"\[(?:ref|level|checked|disabled|expanded|selected|pressed|active|cursor)"
                                    r"(?:=[\w-]+)?\]", rest))
        if m.group(2) == "/url":
            return m.group(1) + "/url: " + re.sub(r"[?#].*", "", rest.split(":", 1)[-1].strip())[:80]
        # names, labels and text of the page are data (possibly people): only roles and attributes stay
        return f"{m.group(1)}{m.group(2)}" + (" \"[text]\"" if QUOTED.search(rest) else "") + (
            " " + attrs if attrs else "") + (": [text]" if re.search(r":\s*\S", QUOTED.sub("", rest)) else "")
    return NAME.sub("[name]", QUOTED.sub(lambda q: q.group(0) if len(q.group(0)) <= 3 else
                                         q.group(0)[0] + NAME.sub("[name]", q.group(0)[1:-1]) + q.group(0)[-1], line))


art = os.path.join(state, "logs", str(run[0]), "artifacts")


for name, st, code, log_path in steps:
    cap = WATCHDOG_CAP if name == "watchdog" else gate_cap
    head = f"==== {name}: {st} (exit {code}) {log_path}"
    print(head)
    used += len(head) + 1
    try:
        with open(log_path, encoding="utf-8", errors="replace") as fh:
            lines = fh.read().splitlines()
    except OSError as exc:
        print(f"(log unreadable: {exc})")
        continue
    # Playwright: failing titles + summary first, then each failure's Error / Expected / Received / locator / spec
    # lines; pytest / vitest: the failed tests by name; any other gate: the end of its log (ruff / mypy summary)
    chosen = e2e_lines(lines) if name.startswith("e2e-real") else unit_lines(lines)
    if name.startswith("e2e-real-"):
        # the shard's backend side of the failure (gates/e2e-real.sh: 500s, tracebacks, "database is locked")
        bpath = os.path.join(art, "backend-errors-" + name.rsplit("-", 1)[-1] + ".log")
        try:
            with open(bpath, encoding="utf-8", errors="replace") as fh:
                berr = [ln for ln in fh.read().splitlines() if ln.strip()]
        except OSError:
            berr = []
        if berr:
            # what failed (the 500s and each traceback's last line, once) before the frames: the output is cut early
            named = list(dict.fromkeys(ln for ln in berr if BACKEND_CAUSE.search(ln)))
            berr = named + [ln for ln in berr if ln not in set(named)]
            chosen = chosen + [f"---- backend errors ({len(berr)} lines kept, first 20)"] + [
                "  " + redact(ln, False) for ln in berr[:20]]
    spent = 0
    for line in chosen:
        line = line[:240]
        if spent + len(line) + 1 > cap:
            print(f"... ({name}: cut at {cap} chars)")
            break
        print(line)
        spent += len(line) + 1
    used += spent
# part 2: the Playwright error-context.md excerpts the run kept (gates/e2e-real.sh -> logs/<run>/artifacts), only
# after every gate had its part, shared across the gates (<= 3 files and 10 lines per file each), redacted here
per_gate = []
for name, *_ in steps:
    if name.startswith("e2e-real-"):
        files = sorted(glob.glob(os.path.join(art, "e2e-shard-" + name.rsplit("-", 1)[-1], "**", "error-context.md"),
                             recursive=True))
        if files:
            per_gate.append((name, files))
lines_left = 120
for n, (name, files) in enumerate(per_gate):
    share = (BUDGET - used) // (len(per_gate) - n)
    if share < 200 or lines_left <= 0:
        print(f"==== error context: {len(per_gate) - n} gate(s) not shown (output budget)")
        break
    print(f"==== error context of {name}: {len(files)} file(s), first {min(3, len(files))} (redacted, 10 lines each)")
    spent = 0
    for path in files[:3]:
        try:
            with open(path, encoding="utf-8", errors="replace") as fh:
                raw = fh.read().splitlines()
        except OSError:
            continue
        rel = "-- " + os.path.relpath(path, art)[:140]
        print(rel)
        spent += len(rel) + 1
        # the page snapshot from its `main` landmark on (the sidebar / navigation lines before it say little)
        snap_at = next((k for k, ln in enumerate(raw) if ln.startswith("# Page snapshot")), None)
        main_at = None if snap_at is None else next(
            (k for k in range(snap_at, len(raw)) if re.match(r"^\s*- main\b", raw[k])), None)
        snapshot, shown = False, 0
        for k, ln in enumerate(raw):
            if not ln.strip() or ln.strip().startswith("```"):
                continue
            if snapshot and main_at is not None and k < main_at:
                continue
            if ln.startswith("# "):
                snapshot = ln.startswith("# Page snapshot")
                out = ln.strip() if ln.strip() in HEADINGS else "# [heading]"
                if snapshot and main_at is not None:
                    out += " (from the main region)"
            else:
                out = redact(ln, snapshot)
            out = "  " + out[:200]
            if spent + len(out) + 1 > share:
                break
            print(out)
            spent, shown, lines_left = spent + len(out) + 1, shown + 1, lines_left - 1
            if shown >= 10 or lines_left <= 0:
                break
        if spent >= share or lines_left <= 0:
            break
    used += spent
"""

# The pod CI picture first (SSM keeps only the first ~24 000 chars of stdout): the newest 12 runs (wait, duration,
# summary), the RUNNING run's gates with their elapsed time, each running e2e shard's progress from its log
# ("shard 2: 143/150 done, 3 failed") and the failing titles of its failed or running gates from their live logs,
# and the step durations of the newest finished run. Read-only (sqlite mode=ro). argv: the pod CI state directory.
POD_STATUS_PY = r"""
import glob, os, re, sqlite3, sys, time
state = sys.argv[1] if len(sys.argv) > 1 else "/var/lib/smartsched-ci"
db_path = os.path.join(state, "ci.sqlite3")
if not os.path.exists(db_path):
    sys.exit(print("pod-ci: no state database"))
db = sqlite3.connect("file:" + db_path + "?mode=ro", uri=True)
now = time.time()


def mins(seconds):
    if seconds is None:
        return "-"
    seconds = int(seconds)
    return f"{seconds // 60}m{seconds % 60:02d}s" if seconds >= 60 else f"{seconds}s"


print("==== pod-ci runs (newest 12): id branch sha state wait duration summary")
for rid, branch, sha, st, created, started, finished, summary in db.execute(
        "SELECT id, branch, sha, state, created_at, started_at, finished_at, summary FROM runs"
        " ORDER BY id DESC LIMIT 12"):
    wait = (started or (finished if st != "queued" else now) or now) - created if created else None
    took = ((finished or now) - started) if started else None
    print(f"#{rid} {branch[:32]} {sha[:7]} {st} wait {mins(wait)} took {mins(took)} {(summary or '')[:110]}")
# the running run: per-gate state + elapsed, and each running e2e shard's progress from its log
done_re = re.compile(r"^\s+(✓|✔|✘|-|ok|x)\s+\d+ ")
total_re = re.compile(r"Running (\d+) tests?")
fail_re = re.compile(r"^\s+(\u2718|x)\s+\d+ ")
unit_re = re.compile(r"^(FAILED|ERROR) tests/|^\s*FAIL\s+\S")
for rid, branch, sha, started in db.execute(
        "SELECT id, branch, sha, started_at FROM runs WHERE state = 'running' ORDER BY id"):
    print(f"==== RUNNING run #{rid} {branch}@{sha[:7]} for {mins(now - started if started else None)}")
    for name, st, s0, s1, code, log_path in db.execute(
            "SELECT name, state, started_at, finished_at, exit_code, log_path FROM steps WHERE run_id = ?"
            " ORDER BY seq", (rid,)):
        took = ((s1 or now) - s0) if s0 else None
        line = f"  {name:<16} {st:<8} {mins(took)}" + (f" exit {code}" if code not in (None, 0) else "")
        text = []
        if log_path and (st in ("failure", "error") or (name.startswith("e2e-real") and st == "running")):
            try:
                with open(log_path, encoding="utf-8", errors="replace") as fh:
                    text = fh.read().splitlines()
            except OSError:
                text = []
        titles = [ln for ln in text if fail_re.match(ln) and "(retry" not in ln]
        if "unit" in name:  # the names of the failed tests, without the values pytest prints after them
            titles = list(dict.fromkeys(ln.split(" - ")[0] for ln in text if unit_re.match(ln)))
        if name.startswith("e2e-real") and st == "running":
            total = next((int(m.group(1)) for ln in text for m in [total_re.search(ln)] if m), None)
            ran = [ln for ln in text if done_re.match(ln) and "(retry" not in ln]
            shard = name.rsplit("-", 1)[-1]
            line += f"  shard {shard}: {len(ran)}/{total if total is not None else '?'} done, {len(titles)} failed"
        print(line)
        # failures show while the run is still going: the failing titles from the gate's live log
        for t in titles[:6]:
            print("      " + t.strip()[:180])
        if len(titles) > 6:
            print(f"      ... {len(titles) - 6} more")
# the newest finished run: step durations (its failed gates and error context: POD_FAILED_GATES_PY, next)
run = db.execute("SELECT id, branch, sha, state FROM runs WHERE finished_at IS NOT NULL AND state != 'superseded'"
                 " ORDER BY finished_at DESC, id DESC LIMIT 1").fetchone()
if run is None:
    sys.exit(print("pod-ci: no finished run"))
print(f"==== step durations of run #{run[0]} {run[1]}@{run[2][:7]}: {run[3]}")
print("  " + ", ".join(f"{n} {st} {mins((s1 - s0) if s0 and s1 else None)}" for n, st, s0, s1 in db.execute(
    "SELECT name, state, started_at, finished_at FROM steps WHERE run_id = ? ORDER BY seq", (run[0],))))
"""

# Read-only diagnostics run on the pod through SSM Run Command (the instance profile has
# AmazonSSMManagedInstanceCore). Output is redacted line by line before it is returned; the failed-gate tails
# come last so the 400-line cap in pod_runtime never cuts them.
POD_DIAG = (
    "python3 - /var/lib/smartsched-ci <<'PODCI_STATUS' 2>&1 | cut -c1-300 | head -c 5000\n"
    + POD_STATUS_PY.lstrip("\n") + "PODCI_STATUS\necho\n"
    + f"python3 - /var/lib/smartsched-ci {FAILED_GATE_TAIL} <<'PODCI_PY' 2>&1 | head -c 12500\n"
    + POD_FAILED_GATES_PY.lstrip("\n") + "PODCI_PY\necho\n"
    # why the CI worker ended (run #256 was "requeued after an interrupted worker"; the [pod-ci] lines below never say
    # why): systemd's own lines about the unit, what the worker wrote outside its log format (a traceback), the kernel's
    # out-of-memory kills and the memory now
    "echo '==== CI worker'; "
    # (the worker's timer starts an idle worker every 5 minutes: its three lines per start are left out)
    "journalctl _PID=1 UNIT=smartsched-ci-worker.service --since '-36h' --no-pager -o short-iso 2>&1 "
    "| grep -vE 'Starting |Finished |Deactivated successfully' | cut -c1-220 | tail -12; "
    # what the system's automatic updates did (run #256's worker got a SIGTERM at 06:35, no memory kill)
    "journalctl -u apt-daily-upgrade.service --since '-36h' --no-pager -o short-iso 2>&1 | cut -c1-200 | tail -6; "
    "grep -E '^(Start-Date|Upgrade|Install)' /var/log/apt/history.log 2>&1 | cut -c1-260 | tail -6; "
    "command -v needrestart 2>&1 || echo 'needrestart: not installed'; "
    "journalctl _SYSTEMD_UNIT=smartsched-ci-worker.service -n 300 --no-pager -o cat 2>&1 | grep -v '\\[pod-ci\\]' "
    "| cut -c1-220 | tail -12; "
    "journalctl -k --since '-6h' --no-pager -o short-iso 2>&1 "
    "| grep -iE 'out of memory|oom-kill|killed process' | cut -c1-260 | tail -6; "
    "free -m 2>&1 | cut -c1-90; "
    # owners/modes of the deploy checkout (git refuses a checkout owned by another user) and its .env
    "stat -c '%U %a %n' /opt/smartsched/src /opt/smartsched/src/.git /opt/smartsched/src/smartsched/deploy/.env 2>&1; "
    "systemctl list-timers 'smartsched-*' --no-pager 2>&1 | head -8; "
    "systemctl is-active smartsched-ci-web.service 2>&1; "
    "docker ps --format '{{.Names}} {{.Status}}' 2>&1 | head -30; "
    # the app stack itself (why the site is down even when CI is idle): boot unit, last good deploy, checkout,
    # .env present, stopped app containers, app images, disk, and the first-boot deploy's own lines
    "echo '==== app stack'; systemctl is-active smartsched-stack.service 2>&1; "
    "journalctl -u smartsched-stack.service -b -n 15 --no-pager -o cat 2>&1 | tail -15; "
    "echo \"deployed-sha: $(cat /var/lib/smartsched-ci/deployed-sha 2>&1)\"; "
    "echo \"checkout: $(git -c safe.directory=* -C /opt/smartsched/src rev-parse --short HEAD 2>&1)\"; "
    "test -f /opt/smartsched/src/smartsched/deploy/.env && echo '.env: present' || echo '.env: MISSING'; "
    "docker ps -a --filter status=exited --filter status=created --format '{{.Names}} {{.Status}}' 2>&1 "
    "| grep -v -e podci- -e smartsched-ci- | head -15; "
    "docker images --format '{{.Repository}}:{{.Tag}} {{.CreatedSince}}' 2>&1 | grep -i smartsched | head -10; "
    "df -h / /var/lib/docker 2>&1 | tail -2; "
    "grep -a -e '\\[pod-bootstrap\\]' -e 'deploy.sh' /var/log/cloud-init-output.log 2>&1 | tail -12; "
    "journalctl -u 'smartsched-ci-*' -n 400 --no-pager -o short-iso 2>&1 | grep '\\[pod-ci\\]' | tail -25\n"
)
POD_OUTPUT_LINES = 700


def pod_runtime(aws: Aws, instance_id: str, sleep: Callable[[float], None] = time.sleep,
                tries: int = 20) -> list[str]:
    ssm = aws.client("ssm")
    try:
        cmd = ssm.send_command(InstanceIds=[instance_id], DocumentName="AWS-RunShellScript",
                               Parameters={"commands": [POD_DIAG]}, TimeoutSeconds=60,
                               Comment="smartsched logs (read-only)")
    except Exception as exc:  # noqa: BLE001 - SSM agent not registered yet, or no permission
        return [f"ssm not available ({error_code(exc) or exc})"]
    command_id = cmd["Command"]["CommandId"]
    for _ in range(tries):
        sleep(3)
        try:
            inv = ssm.get_command_invocation(CommandId=command_id, InstanceId=instance_id)
        except Exception as exc:  # noqa: BLE001 - InvocationDoesNotExist right after send_command
            if error_code(exc) == "InvocationDoesNotExist":
                continue
            return [f"ssm invocation failed ({error_code(exc) or exc})"]
        if inv["Status"] in ("Pending", "InProgress", "Delayed"):
            continue
        text = (inv.get("StandardOutputContent") or "") + (inv.get("StandardErrorContent") or "")
        # the most important blocks come first (SSM keeps the first ~24 000 chars): keep the head
        return [LOG_REDACT.sub(lambda m: (m.group(1) + " [redacted]") if m.group(1) else "[redacted]", line)
                for line in text.splitlines()][:POD_OUTPUT_LINES]
    return ["ssm command still running; try again"]


def cmd_logs(aws: Aws, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """Boot progress from the EC2 serial console (cloud-init tees user-data output there); no SSH or SSM."""
    import base64

    out: dict[str, Any] = {}
    ec2 = aws.client("ec2")
    for inst in find_instances(aws):
        iid = inst["InstanceId"]
        try:
            resp = ec2.get_console_output(InstanceId=iid, Latest=True)
        except Exception as exc:  # noqa: BLE001 - Latest=True needs Nitro; fall back to the boot-time buffer
            log(f"latest console output unavailable ({error_code(exc) or exc}); using the buffered output")
            resp = ec2.get_console_output(InstanceId=iid)
        raw = resp.get("Output") or ""
        try:
            text = base64.b64decode(raw).decode("utf-8", "replace")
        except Exception:  # noqa: BLE001 - boto3 normally returns base64; tolerate already-decoded text
            text = raw
        out[iid] = {"state": inst["State"]["Name"], "captured": str(resp.get("Timestamp", "")),
                    "lines": filter_console(text)}
        if inst["State"]["Name"] == "running":
            out[iid]["runtime"] = pod_runtime(aws, iid, sleep=sleep)
    if not out:
        out["note"] = "no SmartSched instance found"
    return out


def cmd_stop(aws: Aws, sleep: Callable[[float], None] = time.sleep) -> list[str]:
    ids = [i["InstanceId"] for i in find_instances(aws) if i["State"]["Name"] in ("pending", "running")]
    if ids:
        aws.client("ec2").stop_instances(InstanceIds=ids)
        for iid in ids:
            wait_for(lambda iid=iid: instance_state(aws, iid) == "stopped", f"{iid} stopped", sleep=sleep)
    return ids


def cmd_start(aws: Aws, sleep: Callable[[float], None] = time.sleep) -> list[str]:
    insts = find_instances(aws)
    ids = [i["InstanceId"] for i in insts if i["State"]["Name"] in ("stopped", "stopping")]
    for iid in ids:
        wait_for(lambda iid=iid: instance_state(aws, iid) == "stopped", f"{iid} stopped", sleep=sleep)
    if ids:
        aws.client("ec2").start_instances(InstanceIds=ids)
        for iid in ids:
            wait_for(lambda iid=iid: instance_state(aws, iid) == "running", f"{iid} running", sleep=sleep)
    for inst in insts:  # the EIP survives stop/start; re-associate defensively
        addrs = mine(aws.client("ec2").describe_addresses(Filters=tag_filter())["Addresses"])
        if addrs and addrs[0].get("InstanceId") != inst["InstanceId"]:
            associate_eip(aws, addrs[0]["AllocationId"], inst["InstanceId"])
    return ids


def cmd_resize(aws: Aws, s: Settings, account: str, set_budget: bool = False,
               sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """Change the pod's instance type in place: stop, modify, start (the root volume, the EIP and the pod's data
    stay). With ``set_budget`` the budget becomes ``s.budget_usd`` too (a bigger type must not trip the budget
    action); without it the budget is left alone (the --budget-usd default would otherwise lower it)."""
    insts = find_instances(aws)
    if len(insts) != 1:
        raise BootstrapError(f"resize needs exactly one pod instance, found {len(insts)}")
    inst = insts[0]
    iid, before = inst["InstanceId"], inst["InstanceType"]
    ec2 = aws.client("ec2")
    if before != s.instance_type:
        if inst["State"]["Name"] in ("pending", "running"):
            ec2.stop_instances(InstanceIds=[iid])
        wait_for(lambda: instance_state(aws, iid) == "stopped", f"{iid} stopped", sleep=sleep)
        ec2.modify_instance_attribute(InstanceId=iid, InstanceType={"Value": s.instance_type})
        log(f"{iid}: {before} -> {s.instance_type}")
    else:
        log(f"{iid} is already {s.instance_type}")
    cmd_start(aws, sleep=sleep)
    if set_budget:
        ensure_budget(aws, account, s)
    try:  # the pod is already resized: a missing price only drops the estimate
        hourly, _ = ec2_hourly_price(aws, s.region, s.instance_type)
        gp3, _ = gp3_price(aws, s.region)
        estimate: dict[str, Any] | None = estimate_monthly(hourly, gp3, s.volume_gb)
    except BootstrapError as exc:
        log(f"no cost estimate: {exc}")
        estimate = None
    return {"instance_id": iid, "from": before, "to": s.instance_type,
            "budget_usd": s.budget_usd if set_budget else None, "estimate": estimate}


def pod_ci_upgrade_script(s: Settings) -> str:
    """The owner's manual refresh (docs/HANDOFF.md) as one SSM script: pod CI reinstalled from the deploy branch, the
    self-update watcher stopped first (install.sh re-enables it), and the worker restarted so the next gate runs the
    new code (a run in progress is interrupted and requeued by the worker's recovery)."""
    return "\n".join([
        "set -eu",  # SSM runs the script with /bin/sh (dash): no pipefail
        "systemctl stop smartsched-ci-update.path smartsched-ci-update.service || true",
        "rm -rf /tmp/podci-new",
        f"git clone --quiet --depth 1 --branch {shlex.quote(s.deploy_branch)} "
        f"{shlex.quote(f'https://github.com/{s.repo}.git')} /tmp/podci-new",
        "git -C /tmp/podci-new log -1 --format='pod CI from %h %s'",
        "bash /tmp/podci-new/smartsched/deploy/pod-ci/install.sh --upgrade",
        "systemctl stop smartsched-ci-worker.service || true",
        "systemctl start --no-block smartsched-ci-worker.service",
        "systemctl list-timers 'smartsched-*' --no-pager | head -8",
    ])


def cmd_ci_upgrade(aws: Aws, s: Settings, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    insts = [i for i in find_instances(aws) if i["State"]["Name"] == "running"]
    if not insts:
        raise BootstrapError("no running pod instance (start it first)")
    iid = insts[0]["InstanceId"]
    ssm = aws.client("ssm")
    cmd = ssm.send_command(InstanceIds=[iid], DocumentName="AWS-RunShellScript", TimeoutSeconds=60,
                           Parameters={"commands": [pod_ci_upgrade_script(s)], "executionTimeout": ["600"]},
                           Comment="smartsched pod-ci upgrade")
    command_id = cmd["Command"]["CommandId"]
    for _ in range(100):
        sleep(5)
        try:
            inv = ssm.get_command_invocation(CommandId=command_id, InstanceId=iid)
        except Exception as exc:  # InvocationDoesNotExist right after send_command
            if error_code(exc) == "InvocationDoesNotExist":
                continue
            raise
        if inv["Status"] in ("Pending", "InProgress", "Delayed"):
            continue
        text = (inv.get("StandardOutputContent") or "") + (inv.get("StandardErrorContent") or "")
        lines = [LOG_REDACT.sub(lambda m: (m.group(1) + " [redacted]") if m.group(1) else "[redacted]", line)
                 for line in text.splitlines()][-60:]
        if inv["Status"] != "Success":
            raise BootstrapError(f"pod CI upgrade {inv['Status']}:\n" + "\n".join(lines))
        return {"instance_id": iid, "branch": s.deploy_branch, "status": inv["Status"], "output": lines}
    raise BootstrapError("pod CI upgrade still running after 500 s; read `logs`")


POD_STACK_RESTART = "\n".join([
    # The app stack of the LAST GOOD deploy (deployed-sha: a commit that passed every gate) brought back up, the way
    # smartsched-stack.service does at boot: `docker compose up -d --no-build` on the deploy checkout. It deploys
    # nothing new. Before that, what happened to the app containers (state, exit code, last log lines; redacted).
    "set -u",  # SSM runs the script with /bin/sh (dash)
    "echo \"deployed-sha: $(cat /var/lib/smartsched-ci/deployed-sha 2>&1)\"",
    "echo \"checkout: $(git -c safe.directory=* -C /opt/smartsched/src rev-parse --short HEAD 2>&1)\"",
    "echo '==== app containers before'",
    "docker ps -a --filter name=smartsched- --format '{{.Names}} {{.Status}}' 2>&1 | grep -v smartsched-ci- | head -20",
    "for c in smartsched-backend-1 smartsched-frontend-1; do"
    " echo \"==== $c\"; docker inspect -f '{{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}"
    " finished={{.State.FinishedAt}} restarts={{.RestartCount}}' \"$c\" 2>&1 | head -3;"
    " docker logs --tail 25 \"$c\" 2>&1 | tail -25; done",
    "echo '==== docker events (app containers, last 30 min)'",
    "timeout 5 docker events --since 30m --until 0s --filter type=container --filter container=smartsched-backend-1"
    " --filter container=smartsched-frontend-1"
    " --format '{{.Time}} {{.Action}} {{.Actor.Attributes.name}}' 2>&1 | tail -20",
    "echo '==== restart smartsched-stack.service (last good deploy, no build)'",
    "systemctl restart smartsched-stack.service; echo \"restart exit $?\"",
    "journalctl -u smartsched-stack.service -n 25 --no-pager -o cat 2>&1 | tail -25",
    "sleep 20",
    "echo '==== app containers after'",
    "docker ps -a --filter name=smartsched- --format '{{.Names}} {{.Status}}' 2>&1 | grep -v smartsched-ci- | head -20",
    "echo \"local health: $(curl -s -m 10 http://127.0.0.1:8080/api/v1/health 2>&1 | head -c 200)\"",
])


def cmd_stack_restart(aws: Aws, s: Settings, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """Bring the last good app stack back up (no build, no new code) and report why it was down."""
    insts = [i for i in find_instances(aws) if i["State"]["Name"] == "running"]
    if not insts:
        raise BootstrapError("no running pod instance (start it first)")
    iid = insts[0]["InstanceId"]
    ssm = aws.client("ssm")
    cmd = ssm.send_command(InstanceIds=[iid], DocumentName="AWS-RunShellScript", TimeoutSeconds=60,
                           Parameters={"commands": [POD_STACK_RESTART], "executionTimeout": ["300"]},
                           Comment="smartsched app stack restart (last good deploy)")
    command_id = cmd["Command"]["CommandId"]
    for _ in range(60):
        sleep(5)
        try:
            inv = ssm.get_command_invocation(CommandId=command_id, InstanceId=iid)
        except Exception as exc:  # InvocationDoesNotExist right after send_command
            if error_code(exc) == "InvocationDoesNotExist":
                continue
            raise
        if inv["Status"] in ("Pending", "InProgress", "Delayed"):
            continue
        text = (inv.get("StandardOutputContent") or "") + (inv.get("StandardErrorContent") or "")
        lines = [LOG_REDACT.sub(lambda m: (m.group(1) + " [redacted]") if m.group(1) else "[redacted]", line)
                 for line in text.splitlines()][-200:]
        return {"instance_id": iid, "status": inv["Status"], "output": lines}
    raise BootstrapError("stack restart still running after 300 s; read `logs`")


#: an administrator e-mail allowed into the admin-reset script (it is quoted as well; this keeps it a plain address)
ADMIN_EMAIL_RX = re.compile(r"^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})+$")

#: reads stdin (the CLI's stdout: the new password alone), stores it as the SecureString {prefix}/admin_password with
#: the pod's own code (podci.cloud, instance role) and prints only where it went (never the value).
_ADMIN_RESET_WRITER = """\
import re, sys
from podci.cloud import Cloud
lines = [x.strip() for x in sys.stdin.read().splitlines() if x.strip()]
pw = lines[-1] if lines else ""
if not re.fullmatch(r"[A-Za-z0-9]{16,128}", pw):
    print("admin-reset: nothing received from the backend (see above); SSM not changed")
    sys.exit(1)
try:
    Cloud(sys.argv[1], "").put_param("admin_password", pw, True)
except Exception as exc:
    print("admin-reset: the account WAS reset but SSM refused the new value (" + type(exc).__name__ + "); "
          "run admin-reset again")
    sys.exit(1)
print("admin-reset: stored in SSM " + sys.argv[1] + "/admin_password (SecureString)")
"""


def pod_admin_reset_script(email: str | None = None) -> str:
    """The SSM script of ``admin-reset``: ``python -m app.cli reset-admin-password`` inside the running backend
    container, its stdout (the new password, nothing else) piped straight into SSM {prefix}/admin_password. The value
    never reaches this script's output, the SSM command output or the GitHub log. ``email``: the account (default:
    SSM {prefix}/admin_email, then the container's ADMIN_EMAIL)."""
    if email is not None and not ADMIN_EMAIL_RX.fullmatch(email):
        raise BootstrapError("admin-reset: admin= must be a plain e-mail address")
    pyenv = "PYTHONPATH=/opt/smartsched-ci PYTHONDONTWRITEBYTECODE=1"
    read_email = ("import sys; from podci.cloud import Cloud; "
                  "print(Cloud(sys.argv[1], \"\").get_param(\"admin_email\", decrypt=False) or \"\")")
    return "\n".join([
        "set -u",  # SSM runs the script with /bin/sh (dash): no pipefail; the writer refuses an empty input
        "umask 077",
        f"email={shlex.quote(email or '')}",
        f"if [ -z \"$email\" ]; then email=$(env {pyenv} python3 -c {shlex.quote(read_email)} "
        f"{shlex.quote(SSM_PREFIX)} 2>/dev/null || true); fi",
        "case \"$email\" in *@*) echo \"admin-reset: account $email\" ;; *) echo 'admin-reset: no admin e-mail "
        f"(admin=<e-mail> on the POD_ACTION line, or SSM {SSM_PREFIX}/admin_email)'; exit 1 ;; esac",
        "if [ \"$(docker inspect -f '{{.State.Running}}' smartsched-backend-1 2>/dev/null)\" != true ]; then"
        " echo 'admin-reset: the backend container is not running (stack-restart first)'; exit 1; fi",
        # stdout of the CLI = the password only -> the writer's stdin; its stderr (what was done) -> this output
        "docker exec smartsched-backend-1 python -m app.cli reset-admin-password --email \"$email\""
        f" | env {pyenv} python3 -c {shlex.quote(_ADMIN_RESET_WRITER)} {shlex.quote(SSM_PREFIX)}",
    ])


def cmd_admin_reset(aws: Aws, s: Settings, email: str | None = None,
                    sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """Reset the main administrator's password on the pod; the new value lands in SSM {prefix}/admin_password only."""
    script = pod_admin_reset_script(email)
    insts = [i for i in find_instances(aws) if i["State"]["Name"] == "running"]
    if not insts:
        raise BootstrapError("no running pod instance (start it first)")
    iid = insts[0]["InstanceId"]
    ssm = aws.client("ssm")
    cmd = ssm.send_command(InstanceIds=[iid], DocumentName="AWS-RunShellScript", TimeoutSeconds=60,
                           Parameters={"commands": [script], "executionTimeout": ["180"]},
                           Comment="smartsched admin password reset (value to SSM only)")
    command_id = cmd["Command"]["CommandId"]
    for _ in range(40):
        sleep(5)
        try:
            inv = ssm.get_command_invocation(CommandId=command_id, InstanceId=iid)
        except Exception as exc:  # InvocationDoesNotExist right after send_command
            if error_code(exc) == "InvocationDoesNotExist":
                continue
            raise
        if inv["Status"] in ("Pending", "InProgress", "Delayed"):
            continue
        text = (inv.get("StandardOutputContent") or "") + (inv.get("StandardErrorContent") or "")
        lines = [LOG_REDACT.sub(lambda m: (m.group(1) + " [redacted]") if m.group(1) else "[redacted]", line)
                 for line in text.splitlines()][-60:]
        if inv["Status"] != "Success":
            raise BootstrapError(f"admin-reset {inv['Status']}:\n" + "\n".join(lines))
        hint = read_password_hint(s.region)
        log(f"admin password reset; read it with: {hint}")
        return {"instance_id": iid, "status": inv["Status"], "output": lines, "read_admin_password": hint}
    raise BootstrapError("admin-reset still running after 200 s; read `logs`")


def _delete_role(iam: Any, name: str, profile: str | None = None) -> None:
    if profile:
        try:
            prof = iam.get_instance_profile(InstanceProfileName=profile)["InstanceProfile"]
            for r in prof.get("Roles", []):
                iam.remove_role_from_instance_profile(InstanceProfileName=profile, RoleName=r["RoleName"])
            iam.delete_instance_profile(InstanceProfileName=profile)
            log(f"deleted instance profile {profile}")
        except Exception as exc:
            if error_code(exc) != "NoSuchEntity":
                raise
    try:
        iam.get_role(RoleName=name)
    except Exception as exc:
        if error_code(exc) == "NoSuchEntity":
            return
        raise
    for pname in iam.list_role_policies(RoleName=name)["PolicyNames"]:
        iam.delete_role_policy(RoleName=name, PolicyName=pname)
    for p in iam.list_attached_role_policies(RoleName=name)["AttachedPolicies"]:
        iam.detach_role_policy(RoleName=name, PolicyArn=p["PolicyArn"])
    iam.delete_role(RoleName=name)
    log(f"deleted IAM role {name}")


def down_region(aws: Aws, region: str, keep_parameters: bool = False,
                sleep: Callable[[float], None] = time.sleep) -> dict[str, list[str]]:
    """Delete every tagged regional resource (instance, EIP, volumes, SG, alarm, parameters)."""
    ec2 = aws.client("ec2", region)
    done: dict[str, list[str]] = {"instances": [], "eips": [], "volumes": [], "security_groups": [],
                                  "alarms": [], "parameters": []}
    own = f"smartsched{POD.suffix}-"  # the first pod's prefix also matches other pods' alarms: drop those
    others = tuple(f"smartsched{p.suffix}-" for p in PODS.values() if p.name != POD.name and p.suffix)
    alarms = [a for a in aws.client("cloudwatch", region).describe_alarms(AlarmNamePrefix=own)["MetricAlarms"]
              if not a["AlarmName"].startswith(others)]
    if alarms:
        names = [a["AlarmName"] for a in alarms]
        aws.client("cloudwatch", region).delete_alarms(AlarmNames=names)
        done["alarms"] = names
    ids = [i["InstanceId"] for i in find_instances(aws, region)]
    if ids:
        ec2.terminate_instances(InstanceIds=ids)
        done["instances"] = ids

        def all_terminated() -> bool:
            resp = ec2.describe_instances(InstanceIds=ids)
            return all(i["State"]["Name"] == "terminated" for r in resp["Reservations"] for i in r["Instances"])

        wait_for(all_terminated, f"{ids} terminated", sleep=sleep)
    for a in mine(ec2.describe_addresses(Filters=tag_filter())["Addresses"]):
        if a.get("AssociationId"):
            ec2.disassociate_address(AssociationId=a["AssociationId"])
        ec2.release_address(AllocationId=a["AllocationId"])
        done["eips"].append(a["PublicIp"])
    available = {"Name": "status", "Values": ["available"]}
    for v in mine(ec2.describe_volumes(Filters=[*tag_filter(), available])["Volumes"]):
        ec2.delete_volume(VolumeId=v["VolumeId"])
        done["volumes"].append(v["VolumeId"])
    for sg in mine(ec2.describe_security_groups(Filters=tag_filter())["SecurityGroups"]):
        for attempt in range(12):  # ENIs of a just-terminated instance release the SG asynchronously
            try:
                ec2.delete_security_group(GroupId=sg["GroupId"])
                done["security_groups"].append(sg["GroupId"])
                break
            except Exception as exc:
                if error_code(exc) == "DependencyViolation" and attempt < 11:
                    sleep(10)
                    continue
                raise
    if not keep_parameters:
        names = list_parameters(aws, region)
        for i in range(0, len(names), 10):
            aws.client("ssm", region).delete_parameters(Names=names[i:i + 10])
        done["parameters"] = names
    return done


def cmd_down(aws: Aws, account: str, regions: Iterable[str], keep_parameters: bool = False,
             delete_budget: bool = False, sleep: Callable[[float], None] = time.sleep) -> dict[str, Any]:
    """Delete every tagged resource. The budget itself predates the pod and keeps protecting the account,
    so only its stop action is removed (the action's role is deleted below) unless delete_budget."""
    out: dict[str, Any] = {}
    b = aws.client("budgets")
    try:
        actions = b.describe_budget_actions_for_budget(AccountId=account, BudgetName=BUDGET_NAME)["Actions"]
        for a in actions:
            b.delete_budget_action(AccountId=account, BudgetName=BUDGET_NAME, ActionId=a["ActionId"])
        out["budget_actions_deleted"] = [a["ActionId"] for a in actions]
        if delete_budget:
            b.delete_budget(AccountId=account, BudgetName=BUDGET_NAME)
        out["budget"] = "deleted" if delete_budget else f"kept ({BUDGET_NAME})"
    except Exception as exc:
        if error_code(exc) != "NotFoundException":
            raise
        out["budget"] = None
    for region in dict.fromkeys(regions):
        out[region] = down_region(aws, region, keep_parameters=keep_parameters, sleep=sleep)
    iam = aws.client("iam")
    _delete_role(iam, ROLE_NAME, PROFILE_NAME)
    _delete_role(iam, BUDGET_ROLE_NAME)
    leftovers: dict[str, list[str]] = {}
    for region in dict.fromkeys(regions):
        try:
            filters = [{"Key": TAG_KEY, "Values": [TAG_VALUE]}]
            if not POD.legacy:
                filters.append({"Key": POD_TAG_KEY, "Values": [POD.name]})
            resp = aws.client("resourcegroupstaggingapi", region).get_resources(TagFilters=filters)
        except Exception as exc:  # noqa: BLE001 - tag:GetResources is optional for the bootstrap role
            leftovers[region] = [f"not checked ({error_code(exc) or exc}); grant tag:GetResources to verify"]
            continue
        # terminated instances stay visible for ~1 h and cost nothing; everything else is a leftover
        arns = [r["ResourceARN"] for r in mine(resp.get("ResourceTagMappingList", []))
                if ":instance/" not in r["ResourceARN"]]
        if arns:
            leftovers[region] = arns
    out["leftovers"] = leftovers
    return out


def cmd_cost(aws: Aws, s: Settings, account: str, today: dt.date | None = None) -> dict[str, Any]:
    today = today or dt.datetime.now(dt.UTC).date()
    start = today.replace(day=1).isoformat()
    end = (today + dt.timedelta(days=1)).isoformat()
    ce = aws.client("ce")
    out: dict[str, Any] = {"period": {"start": start, "end": end}}

    def total(resp: dict[str, Any]) -> float:
        return round(sum(float(r["Total"]["UnblendedCost"]["Amount"]) for r in resp["ResultsByTime"]), 2)

    out["account_month_to_date_usd"] = total(ce.get_cost_and_usage(
        TimePeriod={"Start": start, "End": end}, Granularity="MONTHLY", Metrics=["UnblendedCost"]))
    # Needs the Project cost-allocation tag activated (Billing console); 0 until then.
    out["tagged_month_to_date_usd"] = total(ce.get_cost_and_usage(
        TimePeriod={"Start": start, "End": end}, Granularity="MONTHLY", Metrics=["UnblendedCost"],
        Filter={"Tags": {"Key": TAG_KEY, "Values": [TAG_VALUE]}}))
    st = cmd_status(aws, s, account)
    out["budget"] = st["budget"]
    out["estimated_monthly_usd"] = st["estimated_monthly_usd"]
    return out


def cmd_plan(s: Settings, public_ip: str = "203.0.113.10") -> dict[str, Any]:
    """Offline: no AWS call. Shows what `up` would create, with fallback prices."""
    hourly = FALLBACK_HOURLY.get((s.region, s.instance_type), 0.0)
    gp3 = FALLBACK_GP3_GB_MONTH.get(s.region, 0.08)
    return {
        "region": s.region,
        "resources": {
            "iam_roles": [ROLE_NAME, BUDGET_ROLE_NAME], "instance_profile": PROFILE_NAME,
            "security_group": {"name": SG_NAME, "ingress": desired_ingress(s.ssh_cidr)},
            "elastic_ip": EIP_NAME,
            "instance": {"name": INSTANCE_NAME, "type": s.instance_type, "arch": arch_for(s.instance_type),
                         "ami": "Ubuntu 24.04 (SSM public parameter, resolved at run time)",
                         "root_volume_gb": s.volume_gb, "volume_type": "gp3", "cpu_credits": s.cpu_credits},
            "alarm": idle_alarm_params(s.region, "i-PLACEHOLDER", s.idle_minutes, s.idle_cpu_percent),
            "budget": {**budget_definition(s.budget_usd), "notifications": budget_notifications(),
                       "subscriber": s.alert_email, "stop_action_at_percent": 100 if s.budget_action else None},
            "pod_role_policy": pod_role_policy("123456789012", s.region, "i-PLACEHOLDER"),
            "parameters": parameter_names(),
        },
        "bootstrap_parameters": sorted(f"{SSM_PREFIX}/bootstrap/{k}" for k, _, _ in s.bootstrap),
        "panel_url_example": f"https://{panel_domain(public_ip)}",
        "estimated_monthly_usd_fallback_prices": estimate_monthly(hourly, gp3, s.volume_gb),
        "user_data_bytes": len(render_user_data(s, panel_domain(public_ip)).encode()),
    }


# ------------------------------------------------------------------------------------------------
# CLI
# ------------------------------------------------------------------------------------------------
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="smartsched_aws.py", description=__doc__.split("\n\n")[0],
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("command", choices=["up", "status", "logs", "stop", "start", "down", "cost", "plan", "preflight",
                                       "put-github-token", "render-user-data", "resize", "ci-upgrade",
                                       "stack-restart", "admin-reset"])
    p.add_argument("--region", default=None,
                   help=f"AWS region, or 'auto' = cheaper of {'/'.join(NEAR_TURKIYE)} (default: $AWS_REGION, "
                        f"$AWS_DEFAULT_REGION, else {DEFAULT_REGION})")
    p.add_argument("--instance-type", default="t4g.large")
    p.add_argument("--volume-gb", type=int, default=40)
    p.add_argument("--ssh-cidr", default=None, help="open 22/tcp to this CIDR (off by default; use SSM)")
    p.add_argument("--budget-usd", type=float, default=100.0)
    p.add_argument("--alert-email", default=DEFAULT_EMAIL)
    p.add_argument("--admin-email", default=DEFAULT_EMAIL)
    p.add_argument("--acme-email", default=DEFAULT_EMAIL)
    p.add_argument("--repo", default=DEFAULT_REPO)
    p.add_argument("--pod", default=None,
                   help=f"which pod: {' | '.join(PODS)} or its branch (default: from --deploy-branch, else gracious); "
                        "each pod has its own instance, names, SSM prefix and budget")
    p.add_argument("--deploy-branch", default=None, help="default: the pod's branch")
    p.add_argument("--ci-branches", default=None, help="comma-separated; default: the pod's CI branches")
    p.add_argument("--cpu-credits", choices=["standard", "unlimited"], default="standard",
                   help="burstable credit mode; standard never bills surplus CPU credits")
    p.add_argument("--idle-minutes", type=int, default=60)
    p.add_argument("--docker-version", default="", help="pin docker-ce, e.g. 5:28.5.1-1~ubuntu.24.04~noble")
    p.add_argument("--no-budget-action", action="store_true")
    p.add_argument("--yes", action="store_true", help="confirm `down`")
    p.add_argument("--keep-parameters", action="store_true", help="`down` keeps the pod's SSM parameters")
    p.add_argument("--delete-budget", action="store_true", help="`down` also deletes the pod's budget")
    p.add_argument("--from-env", default="POD_GITHUB_TOKEN", help="env var holding the token (put-github-token)")
    g = p.add_argument_group(
        "deploy-time settings (`up`; SSM {prefix}/bootstrap/*, written into the database once by the pod's deploy; "
        "secrets from the environment only: AI_API_KEY, SMTP_PASSWORD, GOOGLE_CLIENT_ID/_SECRET, "
        "MICROSOFT_CLIENT_ID/_SECRET/_TENANT)")
    g.add_argument("--org-name", default=None, help="institution name")
    g.add_argument("--ai-provider", default=None, help="anthropic (default), openai, gemini, ... (key: $AI_API_KEY)")
    g.add_argument("--ai-base-url", default=None, help="OpenAI-compatible / Azure endpoint")
    g.add_argument("--smtp-host", default=None)
    g.add_argument("--smtp-port", default=None)
    g.add_argument("--smtp-security", default=None, choices=["starttls", "ssl", "none"])
    g.add_argument("--smtp-user", default=None, help="SMTP user name (password: $SMTP_PASSWORD)")
    g.add_argument("--smtp-from", default=None, help="sender address")
    g.add_argument("--smtp-from-name", default=None)
    g.add_argument("--security-contact", default=None, help="security.txt contact e-mail")
    g.add_argument("--observability", dest="observability", action="store_true", default=None,
                   help="Prometheus/Loki/Grafana on the pod (default: on, the pod has 8 GB)")
    g.add_argument("--no-observability", dest="observability", action="store_false")
    p.add_argument("--json", action="store_true", help="print the result as JSON on stdout")
    p.add_argument("--output-json", default=None, help="also write the (secret-free) result to this file")
    return p


def resolve_region(arg: str | None, env: dict[str, str] | None = None) -> str | None:
    """None means 'auto' (needs prices)."""
    env = os.environ if env is None else env
    value = arg or env.get("AWS_REGION") or env.get("AWS_DEFAULT_REGION") or DEFAULT_REGION
    return None if value == "auto" else value


def settings_from_args(a: argparse.Namespace, region: str) -> Settings:
    return Settings(region=region, instance_type=a.instance_type, volume_gb=a.volume_gb, ssh_cidr=a.ssh_cidr,
                    budget_usd=a.budget_usd, alert_email=a.alert_email, admin_email=a.admin_email,
                    acme_email=a.acme_email, repo=a.repo, deploy_branch=a.deploy_branch or POD.branch,
                    ci_branches=tuple(b for b in a.ci_branches.split(",") if b) if a.ci_branches else POD.ci_branches,
                    cpu_credits=a.cpu_credits,
                    idle_minutes=a.idle_minutes, docker_version=a.docker_version,
                    budget_action=not a.no_budget_action,
                    bootstrap=tuple((k, v, sec) for k, (v, sec) in bootstrap_values(a).items())
                    if a.command in ("up", "plan") else ())


def emit(result: Any, a: argparse.Namespace) -> None:
    text = json.dumps(result, indent=2, default=str)
    if a.output_json:
        Path(a.output_json).write_text(text + "\n", encoding="utf-8")
    print(text)


def main(argv: list[str] | None = None) -> int:
    a = build_parser().parse_args(argv)
    region = resolve_region(a.region)
    try:
        use_pod(resolve_pod(a.pod or a.deploy_branch))
        log(f"pod {POD.name}: branch {a.deploy_branch or POD.branch}, SSM {SSM_PREFIX}, instance {INSTANCE_NAME}")
        if a.command in ("up", "plan"):
            bootstrap_values(a)  # refuse bad deploy-time settings before any AWS call
        if a.command in ("plan", "render-user-data"):
            s = settings_from_args(a, region or NEAR_TURKIYE[0])
            if a.command == "render-user-data":
                sys.stdout.write(render_user_data(s, panel_domain("203.0.113.10")))
            else:
                emit(cmd_plan(s), a)
            return 0
        aws = Aws(region or GLOBAL_REGION)
        ident = preflight(aws)
        log(f"account {ident['account']} as {ident['arn']}")
        if a.command == "preflight":
            emit(ident, a)
            return 0
        if a.command in ("up", "status", "cost"):
            prices = price_table(aws)
            log("on-demand Linux prices:\n" + format_price_table(prices))
            if region is None:
                region = choose_region(prices, a.instance_type)
                log(f"--region auto -> {region} (cheapest of {', '.join(NEAR_TURKIYE)} for {a.instance_type})")
        region = region or DEFAULT_REGION
        aws = Aws(region, session=aws._session, clients=aws._clients)
        s = settings_from_args(a, region)
        if a.command == "up":
            res = cmd_up(aws, s, ident["account"])
            log(f"panel: {res.panel_url} (TLS via Caddy + Let's Encrypt once the pod finishes booting, ~10-15 min)")
            log(f"admin: {res.admin_email}; password: {read_password_hint(region)}")
            emit(res.as_dict(), a)
        elif a.command == "status":
            emit(cmd_status(aws, s, ident["account"]), a)
        elif a.command == "cost":
            emit(cmd_cost(aws, s, ident["account"]), a)
        elif a.command == "logs":
            emit(cmd_logs(aws), a)
        elif a.command == "resize":
            words = argv if argv is not None else sys.argv[1:]
            given = any(x == "--budget-usd" or x.startswith("--budget-usd=") for x in words)
            emit(cmd_resize(aws, s, ident["account"], set_budget=given), a)
        elif a.command == "ci-upgrade":
            emit(cmd_ci_upgrade(aws, s), a)
        elif a.command == "stack-restart":
            emit(cmd_stack_restart(aws, s), a)
        elif a.command == "admin-reset":
            words = argv if argv is not None else sys.argv[1:]
            given = any(x == "--admin-email" or x.startswith("--admin-email=") for x in words)
            emit(cmd_admin_reset(aws, s, a.admin_email if given else None), a)
        elif a.command == "stop":
            emit({"stopped": cmd_stop(aws)}, a)
        elif a.command == "start":
            emit({"started": cmd_start(aws), "parameters": parameter_names()}, a)
        elif a.command == "down":
            if not a.yes:
                raise BootstrapError("`down` deletes the pod, its data and all tagged resources: pass --yes")
            emit(cmd_down(aws, ident["account"], [region, *PRICE_REGIONS], keep_parameters=a.keep_parameters,
                          delete_budget=a.delete_budget), a)
        elif a.command == "put-github-token":
            token = os.environ.get(a.from_env, "").strip()
            if not token:
                log(f"warning: ${a.from_env} is empty; the pod waits until {SSM_PREFIX}/github_token exists")
                return 0
            put_parameter(aws, f"{SSM_PREFIX}/github_token", token, secure=True)
            emit({"stored": f"{SSM_PREFIX}/github_token", "region": region, "type": "SecureString"}, a)
        return 0
    except BootstrapError as exc:
        log(f"ERROR: {exc}")
        return 2


if __name__ == "__main__":
    sys.exit(main())
