'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown, FileDown, FileText, Info, Loader2, Printer, ShieldCheck } from 'lucide-react';
import type { AdvisoryActivity } from '@/types';
import { getAdvisoryReportData } from '@/app/actions/advisory';
import { DateRangeFilter } from '@/components/audit/DateRangeFilter';
import { describeRange, isInDateRange, type DateRange } from '@/lib/period';
import { exportElementToPdf, exportElementToWord } from '@/lib/reportExport';

const fileDate = () => new Date().toISOString().split('T')[0];

export default function AdvisoryReportPage() {
  const reportRef = useRef<HTMLDivElement>(null);
  const [allActivities, setActivities] = useState<AdvisoryActivity[]>([]);
  const [range, setRange] = useState<DateRange>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await getAdvisoryReportData();
        setActivities(data.activities as any);
      } catch (error) {
        console.error('Error loading advisory report:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Oldest activity first, so the period reads in order.
  const activities = useMemo(
    () => allActivities
      .filter(a => isInDateRange(a.activityDate, range))
      .sort((a, b) => new Date(a.activityDate).getTime() - new Date(b.activityDate).getTime()),
    [allActivities, range]
  );

  const totalFindings = activities.reduce((sum, a) => sum + a.findings.length, 0);

  const handleExport = async (kind: 'pdf' | 'word') => {
    if (!reportRef.current) return;
    setIsExporting(true);
    try {
      if (kind === 'pdf') await exportElementToPdf(reportRef.current, `Advisory-Activities-Report-${fileDate()}.pdf`);
      else exportElementToWord(reportRef.current, `Advisory-Activities-Report-${fileDate()}.doc`);
    } catch (error) {
      console.error('Advisory report export error:', error);
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="mt-4 text-sm font-bold uppercase tracking-widest text-muted-foreground animate-pulse">Generating Advisory Report...</p>
      </div>
    );
  }

  const period = range.from || range.to
    ? `during the period ${describeRange(range)}`
    : `up to ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <PageHeader
        title="Advisory Activities Report"
        description="Summary of advisory or consulting audit activities, with recommendations and action plans."
        backHref="/reports"
      >
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="default" size="sm" className="font-bold shadow-sm" disabled={isExporting}>
                {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileDown className="mr-2 h-4 w-4" />}
                Export Report
                <ChevronDown className="ml-2 h-3 w-3 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Export Options</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => handleExport('pdf')} className="cursor-pointer">
                <FileText className="mr-2 h-4 w-4 text-red-500" />
                <span>Export as PDF</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport('word')} className="cursor-pointer">
                <FileText className="mr-2 h-4 w-4 text-blue-500" />
                <span>Export as Word (.doc)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => window.print()} className="cursor-pointer">
                <Printer className="mr-2 h-4 w-4 text-slate-500" />
                <span>Print Version</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </PageHeader>

      <main className="flex-1 p-4 sm:p-6 md:p-12 print:p-0">
        <div className="mx-auto mb-6 max-w-full rounded-lg border bg-card p-4 print:hidden">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-primary">Report Period</p>
          <DateRangeFilter value={range} onChange={setRange} label="Filter by Activity Date" />
          <p className="mt-3 text-xs text-muted-foreground">
            {activities.length} of {allActivities.length} advisory activities in range. Pick the quarter's start and end dates for a quarterly summary.
          </p>
        </div>

        <div
          ref={reportRef}
          className="export-report mx-auto max-w-full space-y-10 bg-white p-8 md:p-16 shadow-2xl print:shadow-none print:p-0"
        >
          <div className="text-center space-y-4 border-b-2 border-black pb-8">
            <div className="flex justify-center mb-2">
              <ShieldCheck className="h-12 w-12 text-primary" />
            </div>
            <h1 className="text-2xl font-black uppercase tracking-widest text-primary">Internal Audit Department</h1>
            <h2 className="text-lg font-bold uppercase tracking-tight text-foreground">
              Summary of Advisory or Consulting Audit Activities
            </h2>
            <p className="text-sm font-semibold text-foreground">
              In connection with the following audit findings {period}
            </p>
            {activities.length > 0 && (
              <p className="text-xs font-bold uppercase tracking-wide text-foreground">
                Activities: {activities.length} | Findings raised: {totalFindings}
              </p>
            )}
          </div>

          {activities.length === 0 ? (
            <div className="py-32 text-center border-2 border-dashed rounded-xl bg-muted/5">
              <Info className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-20" />
              <h3 className="text-lg font-bold text-muted-foreground uppercase">No Advisory Activities Found</h3>
              <p className="text-muted-foreground text-xs mt-1">
                {allActivities.length > 0 ? 'Adjust the date filter.' : 'Record activities from Log Advisory Activity to populate this report.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse border-2 border-black text-black">
                <thead>
                  <tr className="bg-muted/50 text-[10px] font-black uppercase">
                    <th className="w-16 border-2 border-black p-3 text-center">S.N</th>
                    <th className="border-2 border-black p-3 text-left">Detail Audit Findings</th>
                    <th className="border-2 border-black p-3 text-left">Recommendation</th>
                    <th className="border-2 border-black p-3 text-left">Branch Action Plan</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.map((activity, idx) => (
                    <tr key={activity.id} className="align-top text-[11px] leading-relaxed">
                      <td className="border-2 border-black p-3 text-center">
                        <p className="font-bold">{idx + 1}.</p>
                        <p className="mt-1 text-[9px] text-muted-foreground">
                          {new Date(activity.activityDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                      </td>
                      <td className="border-2 border-black p-3">
                        <ul className="list-none space-y-1">
                          {activity.findings.map((finding, i) => (
                            <li key={i} className="flex gap-2">
                              <span aria-hidden="true">&#10146;</span>
                              <span>{finding}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="whitespace-pre-wrap border-2 border-black p-3">{activity.recommendation}</td>
                      <td className="whitespace-pre-wrap border-2 border-black p-3">
                        {activity.actionPlan || <span className="italic text-muted-foreground">Not provided</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-24 pt-8 border-t-2 border-black flex justify-between items-end print:break-inside-avoid">
            <div className="space-y-1">
              <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">Audit Flow platform</p>
              <p className="text-[10px] font-mono">REF: ADV-INT-{Date.now().toString().slice(-6)}</p>
            </div>
            <div className="text-right space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest">Authorized Approval</p>
              <div className="h-12 w-48 border-b-2 border-dotted border-black mb-1"></div>
              <p className="text-xs font-black uppercase">Chief Audit Executive</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
