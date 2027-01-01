import { editorialFeature, featureAccess, canChangeArchivedKind } from '@/lib/admin/individual-permissions';
import {WorkflowGuide} from "@/components/admin/workflow-guide";
import {
  BulkDeleteBar,
  BulkSelectAll,
} from "@/components/admin/bulk-delete-bar";
import { EditorialForm } from "@/components/admin/site/editorial-form";
import {FormBox} from '@/components/admin/form-box';
import {listHref} from '@/lib/admin/form-box-href';
import { Pagination } from "@/components/admin/pagination";
import { KeepNotice } from "@/components/admin/keep-notice";
import { StarterBox } from "@/components/admin/site/starter-box";
import { oldNoticeAge, oldNoticeFilter } from "@/lib/content/old-notices";
import { RowControls } from "@/components/admin/row-controls";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import { formatDate, formatNumber } from "@/lib/admin/format";
import { getFeaturePermission, requireFeaturePage } from "@/lib/admin/guard";
import { pageNumber } from "@/lib/admin/helpers";
import { getPublicSheets } from "@/lib/content/public-sheets";
import { safeImage } from "@/lib/safe-image";
import { Editorial } from "@/models/Editorial";
import { idSchema } from "@/schemas/admin";
import { editorialKinds, type EditorialKind } from "@/types/editorial";
import {
  ArrowLeft,
  CalendarX2,
  FileText,
  Inbox,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

export default async function ContentManager({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    kind?: string;
    page?: string;
    new?: string;
    edit?: string;
    q?: string;
    status?: string;
  }>;
}) {
  const {locale}=await params, query=await searchParams;
  const requested=editorialKinds.includes(query.kind as EditorialKind)?query.kind:query.kind==='other'?'other':'blog';
  const feature=editorialFeature(requested||'blog');
  const user=await requireFeaturePage(feature);
  const restricted=user.role==='content_editor' && !featureAccess(user.role,user.featurePermissions,feature,'write');
  const canDelete=user.role==='admin'||user.role==='superadmin';
  const canArchive=(canDelete||user.role==='staff')&&canChangeArchivedKind(user.role,user.featurePermissions,'editorial',requested);
  const canEdit=!!await getFeaturePermission(feature,'write');
  const page=pageNumber(query.page),digits=await dashboardDigits(user.id),language=locale==='bn'?'bn':'en';
  const kind=requested==='other'?'':requested;
  const returnKind = kind || query.kind || "";
  const filter: Record<string, unknown> = kind
    ? { kind }
    : query.kind === "other"
      ? { kind: { $in: ["testimonial", "topper"] } }
      : {};
  const q = (query.q || "").trim().slice(0, 80);
  const status = ["published", "draft", ...(kind === "notice" ? ["old"] : [])].includes(query.status || "")
    ? query.status || ""
    : "";
  if (q) {
    const re = new RegExp(
      Array.from(q, (c) => (".*+?^${}()|[]\\".includes(c) ? "\\" + c : c)).join(
        "",
      ),
      "i",
    );
    filter.$or = [
      { "title.bn": re },
      { "title.en": re },
      { "category.bn": re },
      { "category.en": re },
    ];
  }
  if (status === "old") Object.assign(filter, oldNoticeFilter());
  else if (status) filter.published = status === "published";
  const t = await getTranslations("cms"),
    a = await getTranslations("admin"),
    r = await getTranslations("adminRedesign"),
    w = await getTranslations("adminWork"),
    v = await getTranslations("adminPages");
  const base = `/admin/content?${new URLSearchParams(returnKind ? { kind: returnKind } : {})}`;
  const editId = idSchema.safeParse(query.edit);
  const editFilter = kind ? { kind } : requested==='other' ? {kind:{$in:['testimonial','topper']}} : {};
  const editing = editId.success
    ? await Editorial.findOne({ _id: editId.data, ...editFilter }).lean()
    : null;
  const formOpen = canEdit && (query.new === "1" || !!editing);
  // An article is long writing, so it keeps the whole page. Everything else is a few boxes over the list.
  const inBox = formOpen && (editing?.kind || kind) !== "blog" && !!returnKind;
  const [total, items, sheets, oldNotices] = await Promise.all([
    Editorial.countDocuments(filter),
    Editorial.find(filter)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * 20)
      .limit(20)
      .lean(),
    formOpen ? getPublicSheets() : Promise.resolve([]),
    kind === "notice" ? Editorial.countDocuments(oldNoticeFilter()) : 0,
  ]);
  const sheetOptions = sheets.map((s) => ({
    slug: s.slug,
    title: locale === "bn" ? s.title.bn : s.title.en || s.title.bn,
  }));
  const names: Record<string, string> = {
    blog: r("items.blog"),
    notice: r("items.notice"),
    video: r("items.video"),
    gallery: r("items.gallery"),
    other: r("items.otherContent"),
  };
  const desc: Record<string, string> = {
    blog: w("blogDesc"),
    notice: w("noticeDesc"),
    video: w("videoDesc"),
    gallery: w("galleryDesc"),
  };
  const heading = names[returnKind] || t("contentTitle");
  const val = editing
    ? {
        id: String(editing._id),
        kind: editing.kind,
        slug: editing.slug,
        titleBn: editing.title.bn,
        titleEn: editing.title.en,
        summaryBn: editing.summary?.bn || "",
        summaryEn: editing.summary?.en || "",
        bodyBn: editing.body?.bn || "",
        bodyEn: editing.body?.en || "",
        categoryBn: editing.category?.bn || "",
        categoryEn: editing.category?.en || "",
        tags: editing.tags.join(", "),
        imageUrl: editing.imageUrl,
        extraImages: editing.extraImages || [],
        sheetSlug: editing.sheetSlug || "",
        videoUrl: editing.videoUrl,
        published: editing.published,
        order: editing.order,
      }
    : undefined;
  const empty: Record<string, [string, string]> = {
    blog: [w("emptyBlog"), w("emptyBlogHelp")],
    notice: [w("emptyNotice"), w("emptyNoticeHelp")],
    video: [w("emptyVideo"), w("emptyVideoHelp")],
    gallery: [w("emptyGallery"), w("emptyGalleryHelp")],
  };
  const [emptyTitle, emptyHelp] = empty[returnKind] || [r("emptyContent"), ""];
  const add = listHref("/admin/content", query, { new: "1" });

  const form = formOpen && (
    <EditorialForm
      key={editing ? String(editing._id) : returnKind}
      ownerKey={user.id}
      sheets={sheetOptions}
      blogOnly={restricted}
      fixedKind={(kind as EditorialKind) || undefined}
      item={val}
    />
  );

  return (
    <div className="cnt">
      <header className="cnt-head">
        <div className="cnt-head-main">
          <span className="cnt-head-icon" aria-hidden="true">
            <FileText size={24} />
          </span>
          <div>
            <h1>
              {formOpen && !inBox
                ? editing
                  ? v("contentEdit", { kind: heading })
                  : v("contentNew", { kind: heading })
                : heading}
            </h1>
            <p>{desc[returnKind] || r("contentDesc")}</p>
          </div>
        </div>
        {formOpen && !inBox ? (
          <Link className="cnt-btn cnt-btn-ghost" href={base}>
            <ArrowLeft size={17} aria-hidden="true" />
            {r("backList")}
          </Link>
        ) : (
          canEdit && (
            <Link className="cnt-btn cnt-btn-primary" href={add}>
              <Plus size={18} aria-hidden="true" />
              {r("addContent")}
            </Link>
          )
        )}
      </header>

      {inBox && (
        <FormBox title={editing ? v("contentEdit", { kind: heading }) : v("contentNew", { kind: heading })} closeHref={listHref("/admin/content", query)}>
          {form}
        </FormBox>
      )}
      {formOpen && !inBox ? (
        <section className="cnt-form-card">{form}</section>
      ) : (
        <>
          {(kind === "blog" || kind === "notice") && <StarterBox />}
          {oldNotices > 0 && status !== "old" && (
            <Link className="cnt-old" href="/admin/content?kind=notice&status=old" data-old-notices>
              <CalendarX2 size={18} aria-hidden="true" />
              {v("oldNotice.ask", { n: oldNotices, count: formatNumber(oldNotices, digits) })}
            </Link>
          )}
          <form className="cnt-filter" aria-label={v("filters")}>
            <input type="hidden" name="kind" value={returnKind} />
            <label className="cnt-field">
              <span>{w("search")}</span>
              <span className="cnt-input-wrap">
                <Search size={17} aria-hidden="true" />
                <input
                  name="q"
                  className="cnt-input"
                  defaultValue={q}
                  placeholder={w("search")}
                />
              </span>
            </label>
            <label className="cnt-field">
              <span>{r("status")}</span>
              <select
                name="status"
                className="cnt-select"
                defaultValue={status}>
                <option value="">{w("all")}</option>
                <option value="published">{w("published")}</option>
                <option value="draft">{w("draft")}</option>
                {kind === "notice" && <option value="old">{v("oldNotice.filter")}</option>}
              </select>
            </label>
            <button className="cnt-btn cnt-btn-primary">
              <Search size={17} aria-hidden="true" />
              {w("search")}
            </button>
            {(q || status) && (
              <Link className="cnt-btn cnt-btn-ghost" href={base}>
                <X size={17} aria-hidden="true" />
                {v("clear")}
              </Link>
            )}
          </form>

          {canDelete && (
            <div className="cnt-bulk">
              <BulkDeleteBar kind="editorial" digits={digits} />
            </div>
          )}

          <section className="cnt-panel">
            <div className="cnt-panel-head">
              <h2>{heading}</h2>
              <span className="cnt-count">
                {v("results", { count: formatNumber(total, digits) })}
              </span>
            </div>

            {items.length ? (
              <div className="cnt-table-wrap">
                <table className="cnt-table">
                  <thead>
                    <tr>
                      {canDelete && (
                        <th className="cnt-th-check">
                          <BulkSelectAll
                            kind="editorial"
                            label={w("selectAll")}
                          />
                        </th>
                      )}
                      <th>{r("title")}</th>
                      <th>{v("modified")}</th>
                      <th>{r("status")}</th>
                      <th>{r("action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const id = String(item._id);
                      const itemName =
                        locale === "bn"
                          ? item.title.bn
                          : item.title.en || item.title.bn;
                      const image = safeImage(item.imageUrl || "");
                      const age = oldNoticeAge(item);
                      return (
                        <tr key={id}>
                          {canDelete && (
                            <td className="cnt-td-check">
                              <input
                                type="checkbox"
                                className="admin-checkbox"
                                name="ids"
                                data-kind="editorial"
                                value={id}
                                aria-label={itemName}
                              />
                            </td>
                          )}
                          <td className="cnt-td-title" data-label={r("title")}>
                            <div className="cnt-title">
                              <span className="cnt-thumb">
                                {image ? (
                                  <img src={image} alt="" />
                                ) : (
                                  <FileText size={22} aria-hidden="true" />
                                )}
                              </span>
                              <div className="cnt-title-text">
                                <strong>{itemName}</strong>
                                <span
                                  className="cnt-kind"
                                  data-kind={item.kind}>
                                  {t(item.kind)}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td data-label={v("modified")}>
                            <span className="cnt-date">
                              {formatDate(item.updatedAt, digits, language)}
                            </span>
                          </td>
                          <td data-label={r("status")}>
                            <span
                              className="cnt-badge"
                              data-status={
                                item.published ? "published" : "draft"
                              }>
                              {item.published ? a("published") : w("draft")}
                            </span>
                            {age > 0 && <span className="cnt-badge" data-status="old">{v("oldNotice.age", { n: age, days: formatNumber(age, digits) })}</span>}
                          </td>
                          <td
                            className="cnt-td-actions"
                            data-label={r("action")}>
                            <div className="cnt-actions">
                              {canEdit && age > 0 && <KeepNotice id={id} />}
                              {canEdit && (
                                <Link
                                  className="cnt-btn cnt-btn-ghost cnt-btn-sm"
                                  href={listHref("/admin/content", query, { edit: id })}>
                                  <Pencil size={15} aria-hidden="true" />
                                  {r("edit")}
                                </Link>
                              )}
                              <RowControls
                                kind="editorial"
                                id={id}
                                name={itemName}
                                canDelete={canDelete}
                                canArchive={canArchive}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="cnt-empty">
                <span className="cnt-empty-icon" aria-hidden="true">
                  <Inbox size={30} />
                </span>
                {q || status ? (
                  <>
                    <p>{w("searchEmpty")}</p>
                    <Link href={base} className="cnt-btn cnt-btn-ghost">
                      <X size={17} aria-hidden="true" />
                      {v("clear")}
                    </Link>
                  </>
                ) : (
                  <>
                    <strong>{emptyTitle}</strong>
                    <p>{emptyHelp}</p>
                    {canEdit && (
                      <Link className="cnt-btn cnt-btn-primary" href={add}>
                        <Plus size={18} aria-hidden="true" />
                        {r("addContent")}
                      </Link>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="cnt-foot">
              <Pagination
                path="/admin/content"
                page={page}
                totalPages={Math.ceil(total / 20)}
                query={{ kind: returnKind, q, status }}
                digits={digits}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
