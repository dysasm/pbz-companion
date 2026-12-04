import { Code2, Copy, Plus, Tag, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SearchField } from '@/components/fields';
import { PageHeader, Panel } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { useApp } from '@/lib/store';

const TAG_LIMIT = 150;

export function RawScreen() {
  const save = useApp((s) => s.save);
  const rawOverview = useApp((s) => s.rawOverview);
  const pending = useApp((s) => s.pending);
  const addGlobalTag = useApp((s) => s.addGlobalTag);
  const removeGlobalTag = useApp((s) => s.removeGlobalTag);

  const [tagQuery, setTagQuery] = useState('');
  const [showAllTags, setShowAllTags] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [sectionJson, setSectionJson] = useState<string>('');
  const [loadingSection, setLoadingSection] = useState(false);
  const reqIdRef = useRef(0);

  const inspectSection = useCallback(async (key: string) => {
    const reqId = ++reqIdRef.current;
    setActiveSection(key);
    setLoadingSection(true);
    try {
      const text = await api.getRawSection(key);
      if (reqId === reqIdRef.current) {
        setSectionJson(text);
      }
    } catch (err) {
      if (reqId === reqIdRef.current) {
        setSectionJson('');
        toast.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoadingSection(false);
      }
    }
  }, []);

  // Re-fetch or clear the currently inspected section whenever the slot or save revision changes.
  const slotKey = save ? `${save.path}::${save.activeSlot}::${save.revision}` : '';
  const prevSlotKeyRef = useRef(slotKey);
  useEffect(() => {
    if (prevSlotKeyRef.current === slotKey) return;
    prevSlotKeyRef.current = slotKey;
    if (!activeSection) return;
    if (!rawOverview?.sections.some((s) => s.key === activeSection)) {
      reqIdRef.current += 1;
      setActiveSection(null);
      setSectionJson('');
      setLoadingSection(false);
      return;
    }
    void inspectSection(activeSection);
  }, [activeSection, inspectSection, rawOverview, slotKey]);

  const matchingTags = useMemo(() => {
    if (!rawOverview) return [];
    const needle = tagQuery.trim().toLowerCase();
    if (!needle) return rawOverview.globalTags;
    return rawOverview.globalTags.filter((t) => t.toLowerCase().includes(needle));
  }, [rawOverview, tagQuery]);

  const visibleTags = useMemo(
    () => (showAllTags ? matchingTags : matchingTags.slice(0, TAG_LIMIT)),
    [matchingTags, showAllTags],
  );

  if (!rawOverview) {
    return <div className="h-64 animate-pulse rounded-xl border bg-card/40" />;
  }

  const busy = pending !== null;

  async function handleAddTag() {
    const trimmed = newTag.trim();
    if (!trimmed) return;
    await addGlobalTag(trimmed);
    setNewTag('');
  }

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(sectionJson);
      toast.success(`Copied ${activeSection} JSON`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not copy to clipboard');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Story Flags & Raw Save JSON"
        description="Inspect any top-level section of the active save slot or manage EventPipeline.GlobalTags directly."
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title={
            <span className="flex items-center gap-2">
              <Tag className="size-4 text-brand" />
              GlobalTags ({rawOverview.globalTags.length})
            </span>
          }
          description="Story flags read by quests, bosses, and points of no return."
        >
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Add a GlobalTag (e.g. xg.村庄.石斧护符情报)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddTag();
                }}
              />
              <Button size="sm" disabled={busy || !newTag.trim()} onClick={() => void handleAddTag()}>
                <Plus />
                Add
              </Button>
            </div>

            <SearchField
              value={tagQuery}
              onChange={(v) => {
                setTagQuery(v);
                setShowAllTags(false);
              }}
              placeholder="Filter existing flags…"
            />

            <div className="scroll-thin max-h-96 divide-y overflow-y-auto rounded-lg border">
              {visibleTags.map((tag) => (
                <div key={tag} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                  <span className="truncate font-mono">{tag}</span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={busy}
                    title="Remove flag"
                    onClick={() => void removeGlobalTag(tag)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))}
              {visibleTags.length === 0 && (
                <div className="p-4 text-center text-xs text-muted-foreground">No flags match that filter.</div>
              )}
              {matchingTags.length > visibleTags.length && (
                <div className="flex items-center justify-between bg-card/50 px-3 py-2 text-[11px] text-muted-foreground">
                  <span>
                    Showing {visibleTags.length} of {matchingTags.length} matching flags
                  </span>
                  <Button size="xs" variant="ghost" onClick={() => setShowAllTags(true)}>
                    Show all
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-2">
              <Code2 className="size-4 text-brand" />
              Slot JSON Sections
            </span>
          }
          description="Read-only pretty JSON viewer for debugging save fields."
          actions={
            activeSection &&
            sectionJson && (
              <Button size="xs" variant="outline" onClick={() => void handleCopyJson()}>
                <Copy />
                Copy JSON
              </Button>
            )
          }
        >
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {rawOverview.sections.map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  onClick={() => void inspectSection(sec.key)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                    activeSection === sec.key
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'bg-background/50 text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  <span className="font-mono">{sec.key}</span>
                  <Badge variant="secondary" className="numeric px-1 py-0 text-[10px]">
                    {sec.len}
                  </Badge>
                </button>
              ))}
            </div>

            <pre className="scroll-thin max-h-96 cursor-default overflow-auto rounded-lg border bg-background/60 p-3 font-mono text-[11px] leading-relaxed select-text">
              {loadingSection
                ? 'Loading section…'
                : activeSection
                  ? sectionJson.slice(0, 120_000) +
                    (sectionJson.length > 120_000 ? '\n… (truncated in viewer; use Copy JSON for full text)' : '')
                  : 'Click a section above to inspect its raw JSON.'}
            </pre>
          </div>
        </Panel>
      </div>
    </div>
  );
}
