'use client';

import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/layout/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { DeleteConfirmationDialog } from '@/components/audit/DeleteConfirmationDialog';
import { CalendarDays, Loader2, Pencil, PlusCircle, Trash2, X, Lightbulb } from 'lucide-react';
import type { AdvisoryActivity } from '@/types';
import { deleteAdvisoryActivity, getAdvisoryActivityData, saveAdvisoryActivity } from '@/app/actions/advisory';
import { parseTitleList } from '@/lib/hierarchy';
import { toInputDate } from '@/lib/period';
import { useToast } from '@/hooks/use-toast';

type FormState = {
  activityDate: string;
  findings: string[];
  recommendation: string;
  actionPlan: string;
};

const emptyForm = (): FormState => ({
  activityDate: toInputDate(new Date()),
  findings: [''],
  recommendation: '',
  actionPlan: '',
});

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function AdvisoryActivitiesPage() {
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [activities, setActivities] = useState<AdvisoryActivity[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdvisoryActivity | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await getAdvisoryActivityData();
      setActivities(data.activities as any);
    } catch (error) {
      toast({ variant: 'destructive', title: 'Load Failed', description: 'Could not load advisory activities.' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm(prev => ({ ...prev, [key]: value }));

  const setFinding = (index: number, value: string) =>
    set('findings', form.findings.map((f, i) => (i === index ? value : f)));

  // Pasting a bulleted list into one row splits it into one row per finding.
  const pasteFindings = (index: number, event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = parseTitleList(event.clipboardData.getData('text'));
    if (items.length < 2) return;
    event.preventDefault();
    const next = [...form.findings];
    next.splice(index, 1, ...items);
    set('findings', next);
  };

  const removeFinding = (index: number) => {
    const next = form.findings.filter((_, i) => i !== index);
    set('findings', next.length > 0 ? next : ['']);
  };

  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
  };

  const startEdit = (activity: AdvisoryActivity) => {
    setEditingId(activity.id);
    setForm({
      activityDate: toInputDate(new Date(activity.activityDate)),
      findings: activity.findings.length > 0 ? activity.findings : [''],
      recommendation: activity.recommendation,
      actionPlan: activity.actionPlan || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const result = await saveAdvisoryActivity(form, editingId ?? undefined);
      if (result.success) {
        toast({ title: editingId ? 'Activity Updated' : 'Activity Recorded', description: 'It now appears in the Advisory Activities Report.' });
        resetForm();
        await loadData();
      } else {
        toast({ variant: 'destructive', title: 'Save Failed', description: result.error });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const result = await deleteAdvisoryActivity(deleteTarget.id);
    if (result.success) {
      toast({ title: 'Activity Deleted' });
      if (editingId === deleteTarget.id) resetForm();
      await loadData();
    } else {
      toast({ variant: 'destructive', title: 'Delete Failed', description: result.error });
    }
    setDeleteTarget(null);
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <PageHeader
        title="Advisory Activities"
        description="Record advisory or consulting audit activities: the findings raised, the recommendation and the branch action plan."
      />
      <main className="flex-1 p-4 sm:p-6 md:p-8">
        <div className="mx-auto max-w-5xl space-y-8">
          <Card className="border-t-4 border-t-primary shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lightbulb className="h-5 w-5 text-primary" />
                {editingId ? 'Edit Advisory Activity' : 'Record Advisory Activity'}
              </CardTitle>
              <CardDescription>Set the activity date, list each finding, then the recommendation and the branch action plan.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="space-y-2">
                    <Label htmlFor="activityDate" className="flex items-center gap-2 text-xs"><CalendarDays className="h-3.5 w-3.5" /> Activity Date</Label>
                    <Input
                      id="activityDate"
                      type="date"
                      className="h-9"
                      value={form.activityDate}
                      max={toInputDate(new Date())}
                      onChange={(e) => set('activityDate', e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-bold">Detail Audit Findings</Label>
                    <Button type="button" variant="outline" size="sm" onClick={() => set('findings', [...form.findings, ''])}>
                      <PlusCircle className="mr-2 h-4 w-4" /> Add Finding
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">One finding per row. Pasting a bulleted list fills several rows at once.</p>
                  <div className="space-y-2">
                    {form.findings.map((finding, index) => (
                      <div key={index} className="flex items-start gap-2">
                        <span className="mt-2 w-6 shrink-0 text-right font-mono text-xs text-muted-foreground">{index + 1}.</span>
                        <Textarea
                          rows={1}
                          className="min-h-9 resize-y text-sm"
                          placeholder="e.g. Absence of dual control of vault cash."
                          value={finding}
                          onChange={(e) => setFinding(index, e.target.value)}
                          onPaste={(e) => pasteFindings(index, e)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9 shrink-0 text-muted-foreground"
                          aria-label={`Remove finding ${index + 1}`}
                          onClick={() => removeFinding(index)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="recommendation" className="text-sm font-bold">Recommendation</Label>
                    <Textarea
                      id="recommendation"
                      className="h-40 resize-y text-sm"
                      placeholder="The branch concerned should take immediate corrective action..."
                      value={form.recommendation}
                      onChange={(e) => set('recommendation', e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="actionPlan" className="text-sm font-bold">Branch Action Plan</Label>
                    <Textarea
                      id="actionPlan"
                      className="h-40 resize-y text-sm"
                      placeholder="The branch acknowledged the auditors' recommendations and committed to..."
                      value={form.actionPlan}
                      onChange={(e) => set('actionPlan', e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 border-t pt-6">
                  {editingId && (
                    <Button type="button" variant="outline" onClick={resetForm}>Cancel Edit</Button>
                  )}
                  <Button type="submit" disabled={isSaving}>
                    {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {editingId ? 'Save Changes' : 'Record Activity'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recorded Activities</CardTitle>
              <CardDescription>{activities.length} recorded. They are listed in the Advisory Activities Report in the Audit Reports Hub.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {activities.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No advisory activities recorded yet.</p>
              ) : (
                activities.map((activity) => (
                  <div key={activity.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{formatDate(activity.activityDate)}</span>
                        <Badge variant="outline" className="text-[10px]">{activity.findings.length} finding{activity.findings.length === 1 ? '' : 's'}</Badge>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{activity.findings.join(' · ')}</p>
                      {activity.createdByName && (
                        <p className="text-[10px] text-muted-foreground">Recorded by {activity.createdByName}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button variant="secondary" size="sm" onClick={() => startEdit(activity)}>
                        <Pencil className="mr-2 h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleteTarget(activity)}>
                        <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <DeleteConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Advisory Activity"
        message={`Delete the advisory activity of ${deleteTarget ? formatDate(deleteTarget.activityDate) : ''}? It will also be removed from the report.`}
      />
    </div>
  );
}
