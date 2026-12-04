import { notFound, redirect } from "next/navigation";
import { requireSiteAdmin } from "@/lib/actions/profiles";
import { getPostForEdit } from "@/lib/actions/posts";
import { PanelPageHeader } from "@/components/panel-page-header";
import { PostEditForm } from "./post-edit-form";

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await requireSiteAdmin())) redirect("/panel");
  const { id } = await params;
  const post = await getPostForEdit(id);
  if (!post) notFound();

  return (
    <div className="space-y-6">
      <PanelPageHeader backHref="/panel/blog" title={post.title} identifier={`/blog/${post.slug}`} />
      <PostEditForm post={post} />
    </div>
  );
}
