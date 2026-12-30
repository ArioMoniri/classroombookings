"use client";
/** /admin/departments (CRBS `Departments`): a department is a programme of the planning lists. */
import { Combine, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useFieldRefusals } from "@/components/admin/field-refusals";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { crbs, crbsError, useCrbsMutation, useDepartments, type Department } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";
import { useIsPhone } from "@/components/bookings/use-is-phone";
import { bookingErrorMessage } from "@/components/bookings/booking-errors";
import { Alert, ConfirmDialog, Field, Loading, PageTitle } from "./kit";
import { useErrorToast } from "./admin-gate";
import { DepartmentDoubles, DepartmentMergeSheet, type MergeStart } from "./department-merge";
import { EntityIcon, IconPicker } from "./icons";

const fold = (s: string) => s.toLocaleLowerCase("tr-TR");

export function DepartmentsAdmin() {
  const { t } = useI18n();
  const list = useDepartments();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Department | "new" | null>(null);
  const [deleting, setDeleting] = useState<Department | null>(null);
  const [merging, setMerging] = useState<MergeStart | null>(null);
  const toastError = useErrorToast();
  const phone = useIsPhone();
  const del = useCrbsMutation((d: Department) => crbs.departments.remove(d.id), [["crbs", "departments"]]);
  const rows = useMemo(() => (list.data ?? []).filter((d) => !q || fold(d.name).includes(fold(q))), [list.data, q]);
  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        title={t("crbs.admin.departments.title")}
        subtitle={t("crbs.departments.lead", { n: list.data?.length ?? 0 })}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            {t("crbs.departments.new")}
          </Button>
        }
      />
      <DepartmentDoubles onOpen={(pair) => setMerging({ pair })} />
      <Input type="search" className="max-w-sm" aria-label={t("crbs.common.search")} placeholder={t("crbs.departments.search")} value={q} onChange={(e) => setQ(e.target.value)} />
      <Card className="py-0">
        {list.isLoading ? (
          <Loading className="px-4" />
        ) : phone ? (
          /* phones (MOBILE.md M-07, T-R2-32): one card per department, the name on line 1, 44 px actions */
          <ul data-testid="departments-cards" aria-label={t("crbs.admin.departments.title")}>
            {rows.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 not-last:edge-hairline-b" data-testid={`department-card-${d.id}`}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 type-headline text-label-1">
                    <EntityIcon name={d.icon} />
                    <span className="truncate">{d.name}</span>
                  </span>
                  <span className="block truncate type-footnote text-label-2">
                    {[d.description || null, t("crbs.departments.usersCount", { n: d.user_count })].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 items-center">
                  <RowActions dep={d} onEdit={() => setEditing(d)} onMerge={() => setMerging({ department: d })} onDelete={() => setDeleting(d)} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Table data-testid="departments-table">
            <TableHeader>
              <TableRow>
                <TableHead className="sticky left-0 z-10 bg-(--mat-thick-solid) pl-4">{t("crbs.common.name")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("crbs.common.description")}</TableHead>
                <TableHead className="text-right">{t("crbs.departments.users")}</TableHead>
                <TableHead pin="end" className="w-24 pr-4">
                  <span className="sr-only">{t("crbs.common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="sticky left-0 z-10 bg-(--mat-thick-solid) pl-4 font-medium text-label-1">
                    <span className="flex items-center gap-1.5">
                      <EntityIcon name={d.icon} />
                      {d.name}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-label-2 md:table-cell">{d.description ?? ""}</TableCell>
                  <TableCell className="text-right tabular-nums text-label-2">{d.user_count}</TableCell>
                  <TableCell pin="end" className="pr-4 text-right whitespace-nowrap">
                    <RowActions dep={d} onEdit={() => setEditing(d)} onMerge={() => setMerging({ department: d })} onDelete={() => setDeleting(d)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>{editing !== null ? <DepartmentForm key={editing === "new" ? "new" : editing.id} dep={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}</DialogContent>
      </Dialog>
      {merging ? <DepartmentMergeSheet start={merging} onClose={() => setMerging(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("crbs.departments.deleteTitle", { name: deleting?.name ?? "" })}
        description={t("crbs.departments.deleteBody")}
        confirmLabel={t("crbs.common.delete")}
        destructive
        busy={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting, { onSuccess: () => setDeleting(null), onError: (e) => (toastError(e), setDeleting(null)) })}
      />
    </div>
  );
}

/** Edit in one tap; merging and deleting, the two that take a department away, behind the row's menu. */
function RowActions({ dep, onEdit, onMerge, onDelete }: { dep: Department; onEdit: () => void; onMerge: () => void; onDelete: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={t("crbs.departments.editNamed", { name: dep.name })} onClick={onEdit}>
        <Pencil />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label={t("crbs.departments.actionsFor", { name: dep.name })} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={onMerge} data-testid={`department-merge-open-${dep.id}`}>
            <Combine aria-hidden />
            {t("crbs.departments.merge.menu")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 aria-hidden />
            {t("crbs.common.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function DepartmentForm({ dep, onClose }: { dep: Department | null; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(dep?.name ?? "");
  const [description, setDescription] = useState(dep?.description ?? "");
  const [icon, setIcon] = useState<string | null>(dep?.icon ?? null);
  const [error, setError] = useState<string | null>(null);
  const refused = useFieldRefusals({ name: "dep-name" });
  const body = { name: name.trim(), description: description.trim() || null, icon };
  const save = useCrbsMutation(() => (dep ? crbs.departments.update(dep.id, body) : crbs.departments.create(body)), [["crbs", "departments"]]);
  return (
    <form
      className="flex flex-col gap-3"
      onInput={refused.clear}
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined, { onSuccess: () => (toast.success(t("crbs.common.saved")), onClose()), onError: (err) => setError(refused.take(err) ? null : bookingErrorMessage(crbsError(err), t)) });
      }}
    >
      <DialogHeader>
        <DialogTitle>{dep ? dep.name : t("crbs.departments.new")}</DialogTitle>
      </DialogHeader>
      <Field label={t("crbs.common.name")} htmlFor="dep-name" error={refused.at.name}>
        <Input {...refused.input("name")} required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("crbs.common.description")} htmlFor="dep-desc">
        <Input id="dep-desc" maxLength={255} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label={t("crbs.icons.label")} htmlFor="dep-icon">
        <IconPicker id="dep-icon" value={icon} onChange={setIcon} />
      </Field>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("crbs.common.cancel")}
        </Button>
        <Button type="submit" disabled={!name.trim()} busy={save.isPending}>
          {t("crbs.common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
