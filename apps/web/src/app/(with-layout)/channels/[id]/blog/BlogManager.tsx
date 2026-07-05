"use client";
import React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2, RefreshCw, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { confirmDialog } from "@/lib/confirm";
import { listWpPosts, deleteWpPost, type WpPost } from "../blogActions";
import { PlanningPanel } from "./PlanningPanel";

export function BlogManager({ channelId }: { channelId: string }) {
  const router = useRouter();
  const [posts, setPosts] = React.useState<WpPost[] | null>(null);

  const loadPosts = React.useCallback(async () => {
    setPosts(null);
    const r = await listWpPosts(channelId);
    if (r.ok) setPosts(r.items ?? []); else { setPosts([]); toast.error(r.error ?? "Yazılar alınamadı"); }
  }, [channelId]);
  React.useEffect(() => { loadPosts(); }, [loadPosts]);

  const compose = (postId?: number) => router.push(`/channels/${channelId}/blog/compose${postId ? `?post=${postId}` : ""}`);
  const del = async (p: WpPost) => {
    if (!(await confirmDialog({ text: `"${p.title}" yazısı silinsin mi?`, danger: true, confirmText: "Evet, sil" }))) return;
    const r = await deleteWpPost(channelId, p.id);
    if (r.ok) { toast.success(r.mediaDeleted ? `Silindi (${r.mediaDeleted} görsel de temizlendi)` : "Silindi"); loadPosts(); } else toast.error(r.error ?? "Silinemedi");
  };

  return (
    <Tabs defaultValue="posts">
      <TabsList>
        <TabsTrigger value="posts">Yazılar</TabsTrigger>
        <TabsTrigger value="planning">Planlama</TabsTrigger>
      </TabsList>

      <TabsContent value="posts" className="pt-4">
        <div className="mb-3 flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadPosts}><RefreshCw className="size-4" /> Yenile</Button>
          <Button size="sm" className="ml-auto" onClick={() => compose()}><Plus className="size-4" /> Yeni İçerik</Button>
        </div>
        {posts === null ? <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          : (
            <div className="rounded-lg border"><Table>
              <TableHeader><TableRow><TableHead>Başlık</TableHead><TableHead>Durum</TableHead><TableHead>Tarih</TableHead><TableHead className="text-right">İşlem</TableHead></TableRow></TableHeader>
              <TableBody>
                {posts.length === 0 ? <TableRow><TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">Yazı yok.</TableCell></TableRow>
                  : posts.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => compose(p.id)}>{p.title}</button></TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.status}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{p.date ? new Date(p.date).toLocaleDateString("tr-TR") : "—"}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {p.link && <a href={p.link} target="_blank" rel="noreferrer" className="mr-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ExternalLink className="size-3.5" /> Sitede Gör</a>}
                        <Button variant="ghost" size="sm" onClick={() => compose(p.id)}><Pencil className="size-4" /></Button>
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => del(p)}><Trash2 className="size-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table></div>
          )}
      </TabsContent>

      <TabsContent value="planning" className="pt-4"><PlanningPanel channelId={channelId} /></TabsContent>
    </Tabs>
  );
}
