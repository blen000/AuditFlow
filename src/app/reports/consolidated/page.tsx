'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import PageHeader from '@/components/layout/PageHeader';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Printer, ShieldCheck, Loader2, Info, Scale, AlertCircle, CircleDollarSign, CheckCircle2, User, FileDown, FileText, ChevronDown, FileJson, Building2, Briefcase, MapPin, FilterX } from 'lucide-react';
import type { AuditFinding, AuditHierarchyNode, Branch, Department, District, StatusData } from '@/types';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { getConsolidatedReportData } from '@/app/actions/reports';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { DateRangeFilter } from '@/components/audit/DateRangeFilter';
import { describeRange, isInDateRange, type DateRange } from '@/lib/period';
import {
  DEFAULT_REPORT_SCOPE,
  SCOPE_ALL,
  SCOPE_ANY,
  describeReportScope,
  matchesReportScope,
  unitColumnLabels,
  type ReportScope,
} from '@/lib/reportScope';
import { ON_THE_SPOT_LABEL } from '@/lib/onTheSpot';

const ALL_STATUSES = 'all';
import { exportElementToPdf, exportElementToWord } from '@/lib/reportExport';

export default function ConsolidatedReportPage() {
  const reportRef = useRef<HTMLDivElement>(null);
  const [allFindings, setFindings] = useState<AuditFinding[]>([]);
  const [range, setRange] = useState<DateRange>({});
  const [hierarchy, setHierarchy] = useState<AuditHierarchyNode[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [scope, setScope] = useState<ReportScope>(DEFAULT_REPORT_SCOPE);
  const [statuses, setStatuses] = useState<StatusData[]>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>(ALL_STATUSES);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await getConsolidatedReportData();
        setFindings(data.findings as any);
        setHierarchy(data.hierarchy as any);
        setBranches(data.branches as any);
        setDepartments(data.departments as any);
        setDistricts(data.districts as any);
        setStatuses(data.statuses as any);
      } catch (error) {
        console.error('Error loading consolidated report:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  const handleExportPDF = async () => {
    if (!reportRef.current) return;
    setIsExporting(true);
    try {
      await exportElementToPdf(reportRef.current, `Consolidated-Activity-Report-${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (error) {
      console.error('PDF Export Error:', error);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportWord = () => {
    if (!reportRef.current) return;
    setIsExporting(true);
    try {
      exportElementToWord(reportRef.current, `Consolidated-Activity-Report-${new Date().toISOString().split('T')[0]}.doc`);
    } catch (error) {
      console.error('Word Export Error:', error);
    } finally {
      setIsExporting(false);
    }
  };

  const scopeLookups = useMemo(() => ({
    departmentNames: new Set(departments.map(d => d.name)),
    districtNames: new Set(districts.map(d => d.name)),
    branchNames: new Set(branches.map(b => b.name)),
    districtByBranch: new Map(branches.map(b => [b.name, b.district])),
  }), [departments, districts, branches]);

  const isSpecific = (value: string) => value !== SCOPE_ANY && value !== SCOPE_ALL;

  // Only offer branches that belong to the selected district.
  const branchOptions = useMemo(
    () => isSpecific(scope.district) ? branches.filter(b => b.district === scope.district) : branches,
    [branches, scope.district]
  );

  const updateScope = (key: keyof ReportScope) => (value: string) => {
    setScope(prev => {
      const next = { ...prev, [key]: value };
      if (key === 'district' && isSpecific(value) && isSpecific(prev.branch)
          && scopeLookups.districtByBranch.get(prev.branch) !== value) {
        next.branch = SCOPE_ANY;
      }
      return next;
    });
  };

  // The Status List from Settings; On the Spot is a built-in status set when the finding is logged.
  const statusOptions = useMemo(
    () => statuses.map(s => s.name).filter(name => name !== ON_THE_SPOT_LABEL),
    [statuses]
  );

  const findings = useMemo(() => {
    const matchesStatus = (f: AuditFinding) =>
      selectedStatus === ALL_STATUSES
      || (selectedStatus === ON_THE_SPOT_LABEL ? !!f.isOnTheSpot : f.status === selectedStatus);
    return allFindings.filter(f =>
      isInDateRange((f.findingDate || f.assignedDate || (f as any).createdAt) as any, range)
      && matchesReportScope(f, scope, scopeLookups)
      && matchesStatus(f)
    );
  }, [allFindings, range, scope, scopeLookups, selectedStatus]);

  const appliedFilters = [
    ...describeReportScope(scope),
    ...(selectedStatus === ALL_STATUSES ? [] : [`Status: ${selectedStatus}`]),
  ];

  // Group findings by hierarchy node ID
  const findingsByNode = useMemo(() => {
    const map: Record<string, AuditFinding[]> = {};
    findings.forEach(f => {
      const nodeId = f.hierarchyNodeId;
      if (nodeId) {
        if (!map[nodeId]) map[nodeId] = [];
        map[nodeId].push(f);
      }
    });
    const when = (f: AuditFinding) => new Date((f.findingDate || f.assignedDate || (f as any).createdAt) as any).getTime() || 0;
    Object.values(map).forEach(list => list.sort((a, b) => when(a) - when(b)));
    return map;
  }, [findings]);

  // Recursive check: does this node or any child have findings?
  const nodeHasFindings = (nodeId: string): boolean => {
    if (findingsByNode[nodeId]?.length > 0) return true;
    const children = hierarchy.filter(n => n.parentId === nodeId);
    return children.some(child => nodeHasFindings(child.id));
  };

  const isRootNode = (node: AuditHierarchyNode) => {
    return !node.parentId || node.parentId === "" || node.parentId === "null";
  };

  const renderHierarchy = (parentId: string | null = null, depth: number = 0) => {
    const nodes = hierarchy.filter(n => {
      if (parentId === null) return isRootNode(n);
      return n.parentId === parentId;
    }).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));

    if (nodes.length === 0) return null;

    return nodes.map(node => {
      const nodeFindings = findingsByNode[node.id] || [];
      const hasDirectFindings = nodeFindings.length > 0;
      const hasContent = nodeHasFindings(node.id);

      if (!hasContent) return null;

      const columnLabels = unitColumnLabels(nodeFindings, scopeLookups);

      return (
        <div key={node.id} className="space-y-4">
          {/* Hierarchical Heading */}
          <div className={cn(
            "flex items-baseline gap-2 mb-2",
            depth === 0 ? "mt-10" : depth === 1 ? "mt-6" : "mt-4"
          )}>
            <span className={cn(
              "font-mono font-black text-primary",
              depth === 0 ? "text-xl" : depth === 1 ? "text-lg" : "text-base"
            )}>
              {node.number}
            </span>
            <h3 className={cn(
              "font-bold uppercase tracking-tight",
              depth === 0 ? "text-xl border-b-2 border-black pb-1" : 
              depth === 1 ? "text-lg border-b border-black/20" : 
              "text-base italic"
            )}>
              {node.title}
            </h3>
          </div>

          {/* Table for this specific node */}
          {hasDirectFindings && (
            <div className="rounded-none border-2 border-black overflow-hidden shadow-sm bg-white mb-8 export-report">
              <Table className="border-collapse table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50 border-b-2 border-black divide-x-2 divide-black">
                    <TableHead className="w-12 text-center font-black text-black uppercase text-[10px] h-12">S.N</TableHead>
                    <TableHead className="min-w-[140px] font-black text-black uppercase text-[10px]">{columnLabels.name}</TableHead>
                    
                    {/* Dynamic Columns from Hierarchy Settings */}
                    {node.customFields?.map(cf => (
                      <TableHead key={cf.id} className="text-center font-black text-black uppercase text-[10px] bg-primary/5 min-w-[100px]">
                        {cf.name}
                      </TableHead>
                    ))}

                    <TableHead className="min-w-[200px] font-black text-black uppercase text-[10px]">Findings / Observations</TableHead>
                    <TableHead className="min-w-[220px] font-black text-black uppercase text-[10px]">Impact / Recommendation</TableHead>
                    <TableHead className="w-28 text-center font-black text-black uppercase text-[10px]">{columnLabels.response}</TableHead>
                    <TableHead className="w-24 text-center font-black text-black uppercase text-[10px]">Status</TableHead>
                    <TableHead className="w-20 text-center font-black text-black uppercase text-[10px]">Risk Level</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y-2 divide-black">
                  {nodeFindings.map((finding, idx) => (
                    <TableRow key={finding.id} className="hover:bg-muted/30 transition-colors divide-x-2 divide-black">
                      <TableCell className="text-center font-bold text-black align-top pt-4 text-xs">{idx + 1}.</TableCell>
                      <TableCell className="text-black font-bold align-top pt-4 text-xs uppercase leading-tight">
                        {finding.branchOrDepartment}
                        {(finding.findingDate || finding.assignedDate) && (
                          <p className="mt-1 text-[9px] font-medium normal-case text-muted-foreground">
                            Finding date: {new Date((finding.findingDate || finding.assignedDate) as any).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                          </p>
                        )}
                      </TableCell>
                      
                      {/* Dynamic Custom Data Cells */}
                      {node.customFields?.map(cf => (
                        <TableCell key={cf.id} className="text-center font-bold text-primary align-top pt-4 text-xs bg-primary/[0.02]">
                          {finding.dynamicValues?.[cf.id] !== undefined ? (
                            cf.type === 'number' ? 
                              Number(finding.dynamicValues[cf.id]).toLocaleString() : 
                              finding.dynamicValues[cf.id]
                          ) : '-'}
                        </TableCell>
                      ))}

                      <TableCell className="text-black text-[11px] leading-relaxed align-top pt-4">
                        <p className="font-medium">{finding.details}</p>
                      </TableCell>

                      <TableCell className="text-black text-[11px] leading-relaxed align-top pt-4 space-y-4">
                        {finding.auditEffect && (
                          <div className="space-y-1">
                            <span className="font-black uppercase text-[9px] underline">Effect:</span>
                            <p className="italic">{finding.auditEffect}</p>
                          </div>
                        )}
                        {finding.recommendation && (
                          <div className="space-y-1">
                            <span className="font-black uppercase text-[9px] underline">Recommendation:</span>
                            <p className="font-bold">{finding.recommendation}</p>
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="text-center align-top pt-4">
                        {finding.isOnTheSpot ? (
                          <span className="text-[10px] font-medium normal-case text-muted-foreground">Not required</span>
                        ) : (
                        <div className="space-y-2">
                          <span className={cn(
                            "text-[10px] font-black uppercase tracking-tighter px-2 py-0.5 rounded-sm border",
                            finding.auditeeAgreement === 'Agreed' ? "bg-green-100 text-green-800 border-green-300" :
                            finding.auditeeAgreement === 'Declined' ? "bg-red-100 text-red-800 border-red-300" :
                            "bg-amber-100 text-amber-800 border-amber-300"
                          )}>
                            {finding.auditeeAgreement}
                          </span>
                          {finding.auditeeResponse && (
                            <p className="text-[9px] text-muted-foreground italic leading-tight px-1">
                              "{finding.auditeeResponse.length > 50 ? finding.auditeeResponse.substring(0, 50) + '...' : finding.auditeeResponse}"
                            </p>
                          )}
                        </div>
                        )}
                      </TableCell>

                      <TableCell className="text-center align-top pt-4">
                        {finding.isOnTheSpot ? (
                          <>
                            <span className="text-[10px] font-black uppercase tracking-tighter px-2 py-0.5 rounded-sm border bg-teal-100 text-teal-800 border-teal-300">
                              {ON_THE_SPOT_LABEL}
                            </span>
                            <p className="mt-2 text-[9px] font-medium normal-case text-muted-foreground">Rectified during the audit</p>
                          </>
                        ) : (
                          <>
                            <span className="text-[10px] font-black uppercase text-black">
                              {finding.followUpStatus || 'Pending'}
                            </span>
                            {finding.status && (
                              <p className="mt-1 text-[9px] font-medium normal-case text-muted-foreground">Workflow: {finding.status}</p>
                            )}
                          </>
                        )}
                      </TableCell>

                      <TableCell className="text-center align-top pt-4">
                        <span className={cn(
                          "text-[10px] font-black uppercase",
                          finding.riskLevel === 'High' ? "text-red-600" :
                          finding.riskLevel === 'Medium' ? "text-amber-600" :
                          "text-green-600"
                        )}>
                          {finding.riskLevel}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Children Recursion */}
          <div className="pl-6 border-l border-dashed border-black/10 space-y-4">
            {renderHierarchy(node.id, depth + 1)}
          </div>
        </div>
      );
    });
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="mt-4 text-sm font-bold uppercase tracking-widest text-muted-foreground animate-pulse">Generating Consolidated Report...</p>
      </div>
    );
  }

  const totalFindingsCount = findings.length;
  const onTheSpotCount = findings.filter(f => f.isOnTheSpot).length;

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <PageHeader 
        title="Consolidated Activity Report" 
        description="Hierarchical master activity report grouped by missions and subsections."
        backHref="/reports"
      >
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                variant="default" 
                size="sm" 
                className="font-bold shadow-sm"
                disabled={isExporting}
              >
                {isExporting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="mr-2 h-4 w-4" />
                )}
                Export Report
                <ChevronDown className="ml-2 h-3 w-3 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Export Options</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleExportPDF} className="cursor-pointer">
                <FileText className="mr-2 h-4 w-4 text-red-500" />
                <span>Export as PDF</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportWord} className="cursor-pointer">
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
          <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-primary">Report Scope</p>
          <div className="flex flex-col items-end gap-4 md:flex-row">
            {([
              { key: 'department', label: 'Department', plural: 'Departments', icon: Briefcase, options: departments },
              { key: 'district', label: 'District', plural: 'Districts', icon: MapPin, options: districts },
              { key: 'branch', label: 'Branch', plural: 'Branches', icon: Building2, options: branchOptions },
            ] as const).map(({ key, label, plural, icon: Icon, options }) => (
              <div key={key} className="w-full space-y-2 md:flex-1">
                <label className="ml-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Icon className="h-3 w-3" /> Filter by {label}
                </label>
                <Select value={scope[key]} onValueChange={updateScope(key)}>
                  <SelectTrigger className="h-11 bg-background">
                    <SelectValue placeholder="No filter" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SCOPE_ANY}>No filter</SelectItem>
                    <SelectItem value={SCOPE_ALL}>All {plural} only</SelectItem>
                    {options.map((o) => (
                      <SelectItem key={o.id ?? o.name} value={o.name}>{o.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}

            <div className="w-full space-y-2 md:flex-1">
              <label className="ml-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <CheckCircle2 className="h-3 w-3" /> Filter by Status
              </label>
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger className="h-11 bg-background">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_STATUSES}>All Statuses</SelectItem>
                  {statusOptions.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                  <SelectItem value={ON_THE_SPOT_LABEL}>{ON_THE_SPOT_LABEL}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {appliedFilters.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-11 text-muted-foreground"
                onClick={() => { setScope(DEFAULT_REPORT_SCOPE); setSelectedStatus(ALL_STATUSES); }}
              >
                <FilterX className="mr-2 h-4 w-4" /> Clear
              </Button>
            )}
          </div>
          <div className="mt-4">
            <DateRangeFilter value={range} onChange={setRange} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{findings.length} of {allFindings.length} findings match the selected scope. "No filter" includes everything; "All … only" limits the report to that kind of unit. Leave the dates blank for the whole reporting history.</p>
        </div>
        <div 
          ref={reportRef}
          className="export-report mx-auto max-w-full space-y-10 bg-white p-8 md:p-16 shadow-2xl print:shadow-none print:p-0"
        >
          
          {/* Institutional Header */}
          <div className="text-center space-y-4 border-b-2 border-black pb-8">
            <div className="flex justify-center mb-2">
              <ShieldCheck className="h-12 w-12 text-primary" />
            </div>
            <h1 className="text-2xl font-black uppercase tracking-widest text-primary">Internal Audit Department</h1>
            <h2 className="text-lg font-bold uppercase tracking-tight text-foreground">
              {range.from || range.to
                ? `Activity Report for the period ${describeRange(range)}`
                : `Activity Report - all periods up to ${new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
            </h2>
            {appliedFilters.length > 0 && (
              <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                {appliedFilters.join(' | ')}
              </p>
            )}
            {totalFindingsCount > 0 && (
              <p className="text-xs font-bold uppercase tracking-wide text-foreground">
                Total findings: {totalFindingsCount} | Requiring follow-up: {totalFindingsCount - onTheSpotCount} | {ON_THE_SPOT_LABEL} (rectified): {onTheSpotCount}
              </p>
            )}
          </div>

          {/* Hierarchical Content */}
          <div className="space-y-2">
            {hierarchy.length > 0 && findings.length === 0 && allFindings.length > 0 ? (
              <div className="py-32 text-center border-2 border-dashed rounded-xl bg-muted/5">
                <Info className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-20" />
                <h3 className="text-lg font-bold text-muted-foreground uppercase">No Findings Match the Selected Scope</h3>
                <p className="text-muted-foreground text-xs mt-1">Adjust the department, district, branch or period filters.</p>
              </div>
            ) : hierarchy.length > 0 ? renderHierarchy() : (
              <div className="py-32 text-center border-2 border-dashed rounded-xl bg-muted/5">
                <Info className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-20" />
                <h3 className="text-lg font-bold text-muted-foreground uppercase">No Audit Data Found</h3>
                <p className="text-muted-foreground text-xs mt-1">Please log findings in the institutional portal to populate this report.</p>
              </div>
            )}
          </div>

          {/* Authorization Footer */}
          <div className="mt-24 pt-8 border-t-2 border-black flex justify-between items-end print:break-inside-avoid">
            <div className="space-y-1">
              <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">Audit Flow platform</p>
              <p className="text-[10px] font-mono">REF: CAR-INT-{Date.now().toString().slice(-6)}</p>
            </div>
            
            <div className="text-right space-y-6">
              <div className="space-y-1">
                <p className="text-[10px] font-black uppercase tracking-widest">Authorized Approval</p>
                <div className="h-12 w-48 border-b-2 border-dotted border-black mb-1"></div>
                <p className="text-xs font-black uppercase">Chief Audit Executive</p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
