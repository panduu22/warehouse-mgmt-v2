"use client";

import { useState } from "react";
import { 
  Building2, 
  ChevronDown, 
  Loader2, 
  Plus, 
  Trash2, 
  Check,
  ArrowLeftRight,
  ShieldAlert
} from "lucide-react";
import { useWarehouse } from "./WarehouseContext";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger,
  DropdownMenuGroup
} from "@/components/ui/dropdown-menu";
import { CreateWarehouseDialog } from "./CreateWarehouseDialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function WarehouseSwitcher() {
    const { activeWarehouse, warehouses, capabilities, switchWarehouse, loading: ctxLoading } = useWarehouse();
    const { data: session } = useSession();
    const user = session?.user as any;
    const userRole = user?.role;
    
    const [open, setOpen] = useState(false);
    const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);

    const handleSwitch = async (id: string, name: string) => {
        if (id === activeWarehouse?.id) return;
        setOpen(false); 
        const success = await switchWarehouse(id);
        if (success) {
            toast.success(`Switched to ${name}`);
        } else {
            toast.error(`Failed to switch to ${name}`);
        }
    };

    const handleDelete = async (e: React.MouseEvent, id: string, name: string) => {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm(`Are you sure you want to delete "${name}"? This action cannot be undone.`)) return;
        
        try {
            const res = await fetch(`/api/warehouses?id=${id}`, { method: "DELETE" });
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to delete");
            }
            toast.success(`Warehouse "${name}" deleted`);
            window.location.reload();
        } catch (err: any) {
            toast.error(err.message);
        }
    };

    const showTrialBadge = Boolean(activeWarehouse?.isTrial);

    // If assigned to a single warehouse, render a static, non-clickable label
    if (capabilities?.isSingleWarehouseUser) {
        return (
            <div className="w-[240px] max-w-full min-h-12 py-1.5 flex items-center gap-3 px-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm shrink-0 text-left cursor-default select-none">
                {ctxLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                ) : (
                    <Building2 className="w-5 h-5 text-primary shrink-0" />
                )}
                <div className="flex flex-col items-start min-w-0 flex-1">
                    <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground leading-none mb-0.5">
                        Storage Unit
                    </span>
                    <span className="text-sm font-bold truncate w-full text-foreground leading-tight">
                        {activeWarehouse?.name || "Loading..."}
                    </span>
                    {showTrialBadge && (
                        <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 leading-none">
                            FREE TRIAL
                        </span>
                    )}
                </div>
            </div>
        );
    }

    return (
        <>
            <DropdownMenu open={open} onOpenChange={setOpen}>
                <DropdownMenuTrigger
                    render={
                        <button
                            suppressHydrationWarning
                            className="w-[240px] max-w-full min-h-12 py-1.5 flex items-center gap-3 px-4 rounded-xl border border-border bg-card/50 backdrop-blur-sm hover:bg-muted/50 transition-all shrink-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            {ctxLoading ? (
                                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            ) : (
                                <Building2 className="w-5 h-5 text-primary shrink-0" />
                            )}
                            <div className="flex flex-col items-start min-w-0 flex-1">
                                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground leading-none mb-0.5">
                                    Storage Unit
                                </span>
                                <span className="text-sm font-bold truncate w-full text-foreground leading-tight">
                                    {activeWarehouse?.name || "Select Unit"}
                                </span>
                                {showTrialBadge && (
                                    <span className="mt-0.5 inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 leading-none">
                                        FREE TRIAL
                                    </span>
                                )}
                            </div>
                            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
                        </button>
                    }
                />
                
                <DropdownMenuContent className="w-[280px] p-2 rounded-2xl shadow-2xl border-border bg-popover/95 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-200 z-50" align="end" sideOffset={8}>
                    <DropdownMenuGroup>
                        <DropdownMenuLabel className="px-3 py-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground flex items-center justify-between">
                            Available Units
                            {ctxLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                        </DropdownMenuLabel>
                        
                        <div className="space-y-1 my-1 max-h-[300px] overflow-y-auto pr-1">
                            {warehouses.length === 0 && !ctxLoading ? (
                                <div className="px-3 py-4 text-center text-muted-foreground">
                                    <ShieldAlert className="w-8 h-8 opacity-20 mx-auto mb-2" />
                                    <p className="text-xs font-bold">No units available</p>
                                </div>
                            ) : (
                                warehouses.map((w: any) => (
                                    <DropdownMenuItem 
                                        key={w._id}
                                        onClick={() => handleSwitch(w._id, w.name)}
                                        className={cn(
                                            "flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all active:scale-[0.98] outline-none",
                                            activeWarehouse?.id === w._id ? "bg-primary/10 text-primary hover:bg-primary/15" : "hover:bg-muted"
                                        )}
                                    >
                                        <div className={cn(
                                            "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                                            activeWarehouse?.id === w._id ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20" : "bg-muted text-muted-foreground"
                                        )}>
                                            <Building2 className="w-4 h-4" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-bold truncate">{w.name}</p>
                                            {w.isMain && (
                                                <p className="text-[8px] font-black uppercase tracking-tighter text-ruby-600">Global Hub</p>
                                            )}
                                        </div>
                                        {activeWarehouse?.id === w._id && (
                                            <div className="w-5 h-5 bg-primary/20 rounded-full flex items-center justify-center">
                                                <Check className="w-3 h-3 text-primary" />
                                            </div>
                                        )}
                                        {capabilities?.canManageWarehouses && !w.isMain && (
                                            <div
                                                role="button"
                                                className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors ml-1"
                                                onClick={(e) => handleDelete(e, w._id, w.name)}
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </div>
                                        )}
                                    </DropdownMenuItem>
                                ))
                            )}
                        </div>
                    </DropdownMenuGroup>

                    {capabilities?.canCreateWarehouse && (
                        <>
                            <DropdownMenuSeparator className="my-2 bg-border/50" />
                            <DropdownMenuItem 
                                onSelect={() => setIsCreateDialogOpen(true)}
                                className="flex items-center gap-3 p-3 rounded-xl text-primary font-bold text-sm bg-primary/5 hover:bg-primary/10 transition-all group active:scale-95 cursor-pointer outline-none"
                            >
                                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                                    <Plus className="w-4 h-4" />
                                </div>
                                Add New Unit
                            </DropdownMenuItem>
                        </>
                    )}

                    {userRole === "STAFF" && !capabilities?.isSingleWarehouseUser && (
                        <>
                            <DropdownMenuSeparator className="my-2 bg-border/50" />
                            <Link href="/" className="w-full flex items-center gap-3 p-3 rounded-xl text-muted-foreground hover:text-foreground font-bold text-sm hover:bg-muted transition-all group active:scale-95">
                                <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground transition-all">
                                    <ArrowLeftRight className="w-4 h-4" />
                                </div>
                                Request Access
                            </Link>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>

            {/* Render Dialog outside Dropdown to fix focus/typing issues */}
            <CreateWarehouseDialog 
                open={isCreateDialogOpen} 
                onOpenChange={setIsCreateDialogOpen}
                onSuccess={() => {
                    setIsCreateDialogOpen(false);
                    setOpen(false);
                }}
            />
        </>
    );
}
