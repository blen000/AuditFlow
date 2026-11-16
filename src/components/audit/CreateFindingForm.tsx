'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useFieldArray, useWatch, Control } from 'react-hook-form';
import * as z from 'zod';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import type { Branch, Department, District, RiskLevelData, Auditor, AuditHierarchyNode } from '@/types';
import { orderHierarchyAsTree } from '@/lib/hierarchy';
import { useRouter } from 'next/navigation';
import { Separator } from '../ui/separator';
import PageHeader from '../layout/PageHeader';
import { PlusCircle, Trash2, ShieldCheck, ChevronDown, Layers, FileText, CalendarIcon, Timer, Info, Search, Settings2, Loader2, Zap } from 'lucide-react';
import { useState, useMemo, useEffect } from 'react';
import { Badge } from '../ui/badge';
import { ScrollArea } from '../ui/scroll-area';
import { cn } from '@/lib/utils';
import { Calendar } from '../ui/calendar';
import { format } from 'date-fns';
import { getFindingFormData, submitFindings } from '@/app/actions/findings';
import { useToast } from '@/hooks/use-toast';

const leafFindingSchema = z.object({
  title: z.string(),
  details: z.string(),
  riskLevel: z.string({ required_error: 'Select a risk level.' }),
  branch: z.string().optional().or(z.literal('')),
  department: z.string().optional().or(z.literal('')),
  district: z.string().optional().or(z.literal('')),
  teamLeader: z.string({ required_error: 'Assign a team leader.' }),
  teamMembers: z.array(z.string()).min(1, 'Select at least one team member.'),
  auditCause: z.string().optional(),
  auditEffect: z.string().optional(),
  recommendation: z.string().optional(),
  involvedAmounts: z.array(z.object({
    name: z.string().min(1, 'Name is required.'),
    amount: z.coerce.number().min(0, 'Amount must be positive.'),
  })).optional(),
  findingDate: z.date().optional(),
  rectificationDate: z.date().optional(),
  reportingPeriod: z.string().optional(),
  tatDays: z.coerce.number().min(1).optional(),
  dynamicValues: z.record(z.any()).optional(),
  isOnTheSpot: z.boolean().default(false),
}).superRefine((f, ctx) => {
  // On the Spot findings were rectified during the audit, so the narrative is optional.
  if (!f.isOnTheSpot && f.details.trim().length < 20) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['details'], message: 'Finding details must be at least 20 characters.' });
  }
  if (f.isOnTheSpot && !f.rectificationDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rectificationDate'], message: 'Select the rectification date.' });
  }
  if (f.isOnTheSpot && f.rectificationDate && f.findingDate && f.rectificationDate < f.findingDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['rectificationDate'], message: 'Cannot be before the finding date.' });
  }
});

const formSchema = z.object({
  hierarchyNodeId: z.string().min(1, 'Please select a predefined location from the audit hierarchy.'),
  findings: z.array(leafFindingSchema).min(1, 'At least one specific finding is required.'),
});

type FormValues = z.infer<typeof formSchema>;

export function CreateFindingForm() {
  const router = useRouter();
  const { toast } = useToast();
  
  const [isLoading, setIsLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [riskLevels, setRiskLevels] = useState<RiskLevelData[]>([]);
  const [auditors, setAuditors] = useState<Auditor[]>([]);
  const [hierarchy, setHierarchy] = useState<AuditHierarchyNode[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      hierarchyNodeId: '',
      findings: [{
        title: '',
        details: '',
        teamLeader: '',
        teamMembers: [],
        riskLevel: '',
        branch: '',
        department: '',
        district: '',
        auditCause: '',
        auditEffect: '',
        recommendation: '',
        involvedAmounts: [],
        tatDays: 15,
        dynamicValues: {},
        isOnTheSpot: false,
      }],
    },
  });

  const { fields: findingFields, append: appendFinding, remove: removeFinding } = useFieldArray({
    control: form.control,
    name: 'findings',
  });

  useEffect(() => {
    async function loadData() {
      try {
        const data = await getFindingFormData();
        setHierarchy(data.hierarchy as any);
        setBranches(data.branches as any);
        setDepartments(data.departments as any);
        setDistricts(data.districts as any);
        setRiskLevels(data.riskLevels as any);
        setAuditors(data.auditors as any);
      } catch (error) {
        toast({
          variant: "destructive",
          title: "Synchronization Error",
          description: "Could not load audit taxonomy from the database."
        });
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [toast]);

  const selectedNodeId = form.watch('hierarchyNodeId');
  const selectedNode = hierarchy.find(n => n.id === selectedNodeId);

  useEffect(() => {
    if (selectedNode) {
      const currentFindings = form.getValues('findings');
      const updatedFindings = currentFindings.map(f => ({
        ...f,
        title: selectedNode.title
      }));
      form.setValue('findings', updatedFindings);
    }
  }, [selectedNode, form]);

  // Tree order (each category followed by its own sub-sections). A search keeps the
  // matches together with their parents so the structure stays readable.
  const filteredHierarchy = useMemo(() => {
    if (!searchQuery) return orderHierarchyAsTree(hierarchy);
    const q = searchQuery.toLowerCase();
    const matches = new Set(
      hierarchy.filter(n => n.title.toLowerCase().includes(q) || n.number.includes(searchQuery)).map(n => n.id)
    );
    return orderHierarchyAsTree(hierarchy, matches);
  }, [hierarchy, searchQuery]);

  // Determine which nodes are leaves (no other node has them as parent)
  const leafIds = useMemo(() => {
    const parentIds = new Set(hierarchy.map(h => h.parentId).filter(Boolean) as string[]);
    return new Set(hierarchy.filter(h => !parentIds.has(h.id)).map(h => h.id));
  }, [hierarchy]);

  async function onSubmit(values: FormValues) {
    try {
      if (selectedNode) {
        values.findings = values.findings.map(f => ({
          ...f,
          title: selectedNode.title
        }));
      }
      // A rectification date picked before On the Spot was switched off must not reach a regular finding.
      values.findings = values.findings.map(f => (f.isOnTheSpot ? f : { ...f, rectificationDate: undefined }));
      
      const result = await submitFindings(values);
      if (result.success) {
        const onTheSpotCount = values.findings.filter(f => f.isOnTheSpot).length;
        toast({
          title: "Mission Logged",
          description: onTheSpotCount > 0
            ? `Audit findings have been committed. ${onTheSpotCount} On the Spot finding(s) are kept for reports and skip the Auditee View follow-up.`
            : "Audit findings have been successfully committed to the database."
        });
        router.push('/auditee-view');
      } else {
        toast({
          variant: "destructive",
          title: "Submission Failed",
          description: result.error || "An error occurred while saving to the live database."
        });
      }
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Submission Failed",
        description: error instanceof Error ? error.message : "An unexpected error occurred."
      });
    }
  }

  if (isLoading) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
        <p className="mt-4 text-sm font-bold uppercase tracking-widest text-muted-foreground animate-pulse">Initializing Audit Taxonomy...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-background">
      <PageHeader
        title="Institutional Audit Log"
        description="Select from the official organizational hierarchy to document findings."
      />
      <main className="flex-1 p-4 sm:p-6 md:p-8">
        <div className="mx-auto max-w-5xl">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              
              <Card className="border-t-4 border-t-primary shadow-lg overflow-hidden">
                <CardHeader className="bg-muted/10">
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-5 w-5 text-primary" />
                    Hierarchical Audit Path
                  </CardTitle>
                  <CardDescription>Pick the standardized node defined in System Settings.</CardDescription>
                </CardHeader>
                <CardContent className="pt-6">
                  <FormField
                    control={form.control}
                    name="hierarchyNodeId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Predefined Taxonomy Selection</FormLabel>
                        <Popover>
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                variant="outline"
                                className={cn("w-full h-14 justify-between bg-muted/20 border-2 border-dashed border-primary/20 hover:border-primary/50", !field.value && "text-muted-foreground")}
                              >
                                {selectedNode ? (
                                  <div className="flex items-center gap-3">
                                    <Badge className="font-mono h-8 w-12 flex justify-center text-base">{selectedNode.number}</Badge>
                                    <div className="text-left">
                                      <p className="font-bold text-foreground leading-none">{selectedNode.title}</p>
                                      <p className="text-[10px] text-muted-foreground uppercase mt-1">Level {selectedNode.level} Official Node</p>
                                    </div>
                                  </div>
                                ) : "Select official audit node..."}
                                <ChevronDown className="h-5 w-5 opacity-50" />
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                            <div className="p-2 border-b bg-muted/30">
                              <div className="relative">
                                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                <Input 
                                  placeholder="Search hierarchy by title or number..." 
                                  className="pl-8 h-9" 
                                  value={searchQuery}
                                  onChange={(e) => setSearchQuery(e.target.value)}
                                />
                              </div>
                            </div>
                            <ScrollArea className="h-[350px]">
                              <div className="p-1">
                                {filteredHierarchy.length > 0 ? (
                                  filteredHierarchy.map((node) => {
                                    const isLeaf = leafIds.has(node.id);
                                    return (
                                      <div 
                                        key={node.id} 
                                        className={cn(
                                          "flex items-center gap-3 p-3 rounded-md transition-colors",
                                          isLeaf ? "cursor-pointer hover:bg-primary/5" : "opacity-60 cursor-not-allowed",
                                          field.value === node.id && "bg-primary/10"
                                        )}
                                        onClick={() => {
                                          if (!isLeaf) {
                                            toast({
                                              title: "Invalid Selection",
                                              description: "Only final (leaf) taxonomy nodes can be chosen for a finding."
                                            });
                                            return;
                                          }
                                          field.onChange(node.id);
                                          setSearchQuery('');
                                        }}
                                      >
                                        <div className="flex items-center">
                                          {Array.from({ length: node.level - 1 }).map((_, i) => (
                                            <div key={i} className="w-3 border-l h-4 ml-1" />
                                          ))}
                                          <Badge variant="outline" className="font-mono text-[10px] h-5 py-0 min-w-8 flex justify-center">{node.number}</Badge>
                                        </div>
                                        <div className="flex items-center w-full">
                                          <span className={cn("text-sm truncate", node.level === 1 ? "font-bold" : "font-medium text-muted-foreground")}>{node.title}</span>
                                          {!isLeaf && (
                                            <span className="text-[11px] text-muted-foreground ml-auto uppercase">Category</span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <div className="p-8 text-center text-xs text-muted-foreground">No matches found in taxonomy.</div>
                                )}
                              </div>
                            </ScrollArea>
                          </PopoverContent>
                        </Popover>
                        <FormDescription>
                          All titles and levels are pre-configured in Settings {'>'} Hierarchy &amp; Titles.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </CardContent>
              </Card>

              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold flex items-center gap-2">
                    <FileText className="h-5 w-5 text-muted-foreground" />
                    Findings & Observations
                  </h3>
                  <Button 
                    type="button" 
                    variant="outline" 
                    size="sm" 
                    disabled={!selectedNodeId}
                    onClick={() => appendFinding({
                      title: selectedNode?.title || '',
                      details: '',
                      teamLeader: '',
                      teamMembers: [],
                      riskLevel: '',
                      branch: '',
                      department: '',
                      district: '',
                      auditCause: '',
                      auditEffect: '',
                      recommendation: '',
                      involvedAmounts: [],
                      tatDays: 15,
                      dynamicValues: {},
                      isOnTheSpot: false,
                    })}
                  >
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Add Another Finding
                  </Button>
                </div>

                {!selectedNodeId ? (
                  <div className="text-center py-16 border-2 border-dashed rounded-2xl bg-muted/5">
                    <Info className="h-10 w-10 mx-auto mb-3 text-muted-foreground opacity-30" />
                    <p className="text-muted-foreground font-semibold">Identify the institutional node first to start documenting.</p>
                  </div>
                ) : (
                  <div className="space-y-8">
                    {findingFields.map((field, index) => (
                      <Card key={field.id} className="border-2 shadow-sm overflow-hidden bg-background">
                        <div className="p-4 bg-muted/20 border-b flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <Badge variant="secondary" className="font-mono font-bold">
                              {selectedNode?.number}
                            </Badge>
                            <span className="text-sm font-bold text-foreground flex items-center gap-2">
                              {selectedNode?.title}
                              {findingFields.length > 1 && (
                                <Badge variant="outline" className="text-[10px] uppercase font-bold text-muted-foreground bg-background">
                                  Entry #{index + 1}
                                </Badge>
                              )}
                            </span>
                          </div>
                          {findingFields.length > 1 && (
                            <Button 
                              type="button" 
                              variant="ghost" 
                              size="icon" 
                              className="h-8 w-8 text-destructive" 
                              onClick={() => removeFinding(index)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                        <CardContent className="p-6">
                          <LeafDetailFields 
                            prefix={`findings.${index}`} 
                            control={form.control} 
                            branches={branches} 
                            departments={departments}
                            districts={districts}
                            riskLevels={riskLevels} 
                            auditors={auditors} 
                            selectedNode={selectedNode}
                          />
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-6 border-t">
                <Button type="button" variant="outline" onClick={() => router.push('/dashboard')}>Cancel</Button>
                <Button type="submit" size="lg" disabled={!selectedNodeId}>Log Standardized Audit Findings</Button>
              </div>
            </form>
          </Form>
        </div>
      </main>
    </div>
  );
}

function LeafDetailFields({ 
  prefix, 
  control, 
  branches, 
  departments,
  districts,
  riskLevels, 
  auditors,
  selectedNode
}: { 
  prefix: string; 
  control: Control<FormValues>;
  branches: Branch[];
  departments: Department[];
  districts: District[];
  riskLevels: RiskLevelData[];
  auditors: Auditor[];
  selectedNode?: AuditHierarchyNode;
}) {
  const isOnTheSpot = useWatch({ control, name: `${prefix}.isOnTheSpot` as any });
  const findingDate = useWatch({ control, name: `${prefix}.findingDate` as any }) as Date | undefined;
  const optionalHint = isOnTheSpot
    ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(Optional)</span>
    : null;

  return (
    <div className="space-y-8">
      <FormField
        control={control}
        name={`${prefix}.isOnTheSpot` as any}
        render={({ field }) => (
          <FormItem
            className={cn(
              "flex flex-row items-center justify-between gap-4 rounded-lg border p-4 space-y-0 transition-colors",
              field.value && "border-teal-500/50 bg-teal-500/5"
            )}
          >
            <div className="space-y-1">
              <FormLabel className="flex items-center gap-2 text-sm font-bold">
                <Zap className={cn("h-4 w-4", field.value ? "text-teal-600" : "text-muted-foreground")} />
                On the Spot
              </FormLabel>
              <FormDescription className="text-xs">
                {field.value
                  ? "Rectified during the audit. Recorded as On the Spot for reports, with no auditee response or follow-up."
                  : "Turn on if this gap was identified and rectified during the audit itself."}
              </FormDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className={cn("text-xs font-bold uppercase", field.value ? "text-teal-700" : "text-muted-foreground")}>
                {field.value ? 'On' : 'Off'}
              </span>
              <FormControl>
                <Switch
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  aria-label="On the Spot"
                  className="data-[state=unchecked]:bg-muted-foreground/50 data-[state=checked]:bg-teal-600 shadow-inner"
                />
              </FormControl>
            </div>
          </FormItem>
        )}
      />18

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5" /> Resource Allocation
          </h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField
              control={control}
              name={`${prefix}.teamLeader` as any}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Team Leader</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger className="h-9"><SelectValue placeholder="Leader" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {auditors.map(a => (
                        <SelectItem key={a.id} value={a.fullName}>
                          <div className="flex flex-col items-start text-left">
                            <span className="font-medium">{a.fullName}</span>
                            <span className="text-[9px] text-muted-foreground uppercase leading-none">{a.role}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name={`${prefix}.teamMembers` as any}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Members</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button variant="outline" className={cn("w-full justify-between h-9 px-3 text-xs", !field.value?.length && "text-muted-foreground")}>
                          <span className="truncate">
                            {field.value?.length > 0 ? `${field.value.length} assigned` : "Select..."}
                          </span>
                          <ChevronDown className="h-3 w-3 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[250px] p-0" align="start">
                      <ScrollArea className="h-48 p-2">
                        <div className="space-y-1">
                          {auditors.map(a => (
                            <div key={a.id} className="flex items-center space-x-2 p-1 hover:bg-muted rounded group">
                              <Checkbox 
                                id={`member-${prefix}-${a.id}`} 
                                checked={field.value?.includes(a.fullName)}
                                onCheckedChange={(checked) => {
                                  const newValue = checked ? [...(field.value || []), a.fullName] : field.value?.filter((v: string) => v !== a.fullName);
                                  field.onChange(newValue);
                                }}
                              />
                              <label htmlFor={`member-${prefix}-${a.id}`} className="text-xs cursor-pointer w-full flex flex-col">
                                <span className="font-semibold">{a.fullName}</span>
                                <span className="text-[9px] text-muted-foreground uppercase">{a.role}</span>
                              </label>
                            </div>
                          ))}
                        </div>
                      </ScrollArea>
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        <div className="space-y-4">
          <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground flex items-center gap-2">
            <Timer className="h-3.5 w-3.5" /> Performance Cycle
          </h4>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField
              control={control}
              name={`${prefix}.findingDate` as any}
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Finding Date</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button variant={"outline"} className={cn("w-full h-9 pl-3 text-left font-normal text-xs", !field.value && "text-muted-foreground")}>
                          {field.value ? format(field.value, "MMM d, yyyy") : <span>Date</span>}
                          <CalendarIcon className="ml-auto h-3 w-3 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar mode="single" selected={field.value} onSelect={field.onChange} disabled={(date) => date > new Date()} initialFocus />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />
            {isOnTheSpot && (
              <FormField
                control={control}
                name={`${prefix}.rectificationDate` as any}
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>Rectification Date</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button variant={"outline"} className={cn("w-full h-9 pl-3 text-left font-normal text-xs", !field.value && "text-muted-foreground")}>
                            {field.value ? format(field.value, "MMM d, yyyy") : <span>Date</span>}
                            <CalendarIcon className="ml-auto h-3 w-3 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) => date > new Date() || (!!findingDate && date < findingDate)}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
            <FormField
              control={control}
              name={`${prefix}.tatDays` as any}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>TAT Goal (Days)</FormLabel>
                  <FormControl><Input type="number" className="h-9" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-6">
        <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Detailed Observation</h4>
        
        {/* Dynamic Custom Fields Section */}
        {selectedNode?.customFields && selectedNode.customFields.length > 0 && (
          <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 space-y-4">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-primary tracking-widest">
              <Settings2 className="h-3.5 w-3.5" /> Dynamic Node-Specific Fields
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedNode.customFields.map((cf) => (
                <FormField
                  key={cf.id}
                  control={control}
                  name={`${prefix}.dynamicValues.${cf.id}` as any}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">{cf.name}</FormLabel>
                      <FormControl>
                        <Input 
                          type={cf.type === 'number' ? 'number' : 'text'} 
                          className="h-9" 
                          placeholder={cf.type === 'string' ? `Enter ${cf.name.toLowerCase()} (letters and numbers)...` : `Enter ${cf.name.toLowerCase()}...`}
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FormField
            control={control}
            name={`${prefix}.riskLevel` as any}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Inherent Risk</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger className="h-9"><SelectValue placeholder="Severity" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {riskLevels.map(l => <SelectItem key={l.id} value={l.name}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name={`${prefix}.branch` as any}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Branch</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger className="h-9"><SelectValue placeholder="Select Branch" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {branches.map(b => <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name={`${prefix}.department` as any}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Department</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger className="h-9"><SelectValue placeholder="Select Department" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {departments.map(d => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={control}
            name={`${prefix}.district` as any}
            render={({ field }) => (
              <FormItem>
                <FormLabel>District</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger className="h-9"><SelectValue placeholder="Select District" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {districts.map(d => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={control}
          name={`${prefix}.details` as any}
          render={({ field }) => (
            <FormItem>
              <FormLabel>Narrative Explanation{optionalHint}</FormLabel>
              <FormControl><Textarea className="h-24 resize-none" placeholder="Elaborate on the control gap or discrepancy observed..." {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <Separator />

      <div className="space-y-4">
         <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Impact & Resolution</h4>
         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
           <FormField
              control={control}
              name={`${prefix}.auditCause` as any}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Root Cause{optionalHint}</FormLabel>
                  <FormControl><Textarea className="h-20 resize-none text-xs" {...field} /></FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name={`${prefix}.auditEffect` as any}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Business Effect{optionalHint}</FormLabel>
                  <FormControl><Textarea className="h-20 resize-none text-xs" {...field} /></FormControl>
                </FormItem>
              )}
            />
         </div>
         <FormField
            control={control}
            name={`${prefix}.recommendation` as any}
            render={({ field }) => (
              <FormItem>
                <FormLabel>Auditor's Recommendation{optionalHint}</FormLabel>
                <FormControl><Textarea className="h-20 resize-none text-xs" placeholder="Suggested remedial measures..." {...field} /></FormControl>
              </FormItem>
            )}
          />
      </div>
    </div>
  );
}