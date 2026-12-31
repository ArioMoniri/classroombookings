# First-load JS per route from the Turbopack build of the running stack (no next build).
# first-load = rootMainFiles (build-manifest) + entryJSFiles of every segment on the route (root layout, (app) layout, page).
# Sizes: gzip -6 of each chunk file (python zlib), kB = 1000 bytes.
import json, zlib, os, sys, glob
root = sys.argv[1]
bm = json.load(open(f"{root}/build-manifest.json"))
def gz(p):
    b = open(p, "rb").read()
    return len(b), len(zlib.compress(b, 6))
cache = {}
def size(f):
    f = f.replace("/_next/", "")
    if f not in cache: cache[f] = gz(f"{root}/{f}")
    return cache[f]
routes = {
 "/login": "server/app/login/page_client-reference-manifest.js",
 "/dashboard": "server/app/(app)/dashboard/page_client-reference-manifest.js",
 "/reserve": "server/app/(app)/reserve/page_client-reference-manifest.js",
 "/bookings": "server/app/(app)/bookings/page_client-reference-manifest.js",
 "/my-bookings": "server/app/(app)/my-bookings/page_client-reference-manifest.js",
 "/admin": "server/app/(app)/admin/page_client-reference-manifest.js",
 "/admin/ai": "server/app/(app)/admin/ai/page_client-reference-manifest.js",
 "/admin/ops": "server/app/(app)/admin/ops/page_client-reference-manifest.js",
 "/settings": "server/app/(app)/settings/page_client-reference-manifest.js",
 "/profile": "server/app/(app)/profile/page_client-reference-manifest.js",
 "/exams/invigilation": "server/app/(app)/exams/invigilation/page_client-reference-manifest.js",
 "/find-room": "server/app/(app)/find-room/page_client-reference-manifest.js",
 "/timetable": "server/app/(app)/timetable/page_client-reference-manifest.js",
}
rootmain = bm["rootMainFiles"]
rm_raw = sum(size(f)[0] for f in rootmain); rm_gz = sum(size(f)[1] for f in rootmain)
print(f"rootMainFiles: {len(rootmain)} files, raw {rm_raw/1000:.1f} kB, gz {rm_gz/1000:.1f} kB")
for f in rootmain: print(f"  {f} raw {size(f)[0]/1000:.1f} gz {size(f)[1]/1000:.1f}")
rows = []
for route, mf in routes.items():
    if not os.path.exists(f"{root}/{mf}"): print("missing", route); continue
    s = open(f"{root}/{mf}").read(); m = json.loads(s[s.index("= {") + 2:].rstrip().rstrip(";"))
    segs = {k.split("/src/app")[-1]: v for k, v in m["entryJSFiles"].items()}
    want = [k for k in segs if k.endswith("/layout") or k.endswith("/page") or k.endswith("/template")]
    files = set(rootmain)
    per = {}
    for k in want:
        fs = [f.replace("/_next/", "") for f in segs[k]]
        per[k] = (len(fs), sum(size(f)[1] for f in fs) / 1000, max(size(f)[1] for f in fs) / 1000)
        files.update(fs)
    raw = sum(size(f)[0] for f in files) / 1000; g = sum(size(f)[1] for f in files) / 1000
    async_n = sum(1 for v in m["clientModules"].values() if v.get("async"))
    rows.append((route, len(files), raw, g, per, async_n))
print()
print("| route | files | raw kB | gz kB | segments (files, gz sum, gz max) |")
for route, n, raw, g, per, an in rows:
    segtxt = "; ".join(f"{k} {c}f {s:.1f}/{mx:.1f}" for k, (c, s, mx) in per.items())
    print(f"| {route} | {n} | {raw:.1f} | {g:.1f} | {segtxt} |")
# the root layout chunk(s): /src/app/layout entry files
s = open(f"{root}/{routes['/dashboard']}").read(); m = json.loads(s[s.index("= {") + 2:].rstrip().rstrip(";"))
for k, v in m["entryJSFiles"].items():
    if k.endswith("/src/app/layout") or k.endswith("/(app)/layout"):
        print(k.split("/src/app")[-1])
        for f in sorted(v, key=lambda f: -size(f)[1]): print(f"   {f} raw {size(f)[0]/1000:.1f} gz {size(f)[1]/1000:.1f}")
# language chunks: find the chunks that contain the tr/en message json
import re
for f in glob.glob(f"{root}/static/chunks/*.js"):
    b = open(f, "rb").read()
    if b'"nav.tab.myBookings"' in b or b"nav.tab.myBookings" in b:
        print("messages chunk", f.split("/.next/")[-1], f"raw {len(b)/1000:.1f} gz {len(zlib.compress(b,6))/1000:.1f}")
