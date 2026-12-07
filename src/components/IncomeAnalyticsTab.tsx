"use client";

import React, { useState, useEffect, useMemo } from "react";
import { ref as dbRef, onValue, get } from "firebase/database";
import { db } from "@/lib/firebase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Badge } from "./ui/badge";
import { Progress } from "./ui/progress";
import { useToast } from "@/hooks/use-toast";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  Package,
  AlertTriangle,
  Plus,
  RefreshCw,
  Settings2,
  RotateCcw,
  Coins,
  CheckCircle2,
  History,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";

interface SaywithRecordSummary {
  id: string;
  name: string;
  enabled: boolean;
  createdAt?: string;
}

interface RestockEntry {
  id: string;
  qty: number;
  addedAt: string;
  note?: string;
}

interface IncomeInventoryConfig {
  pricePerContent: number;
  stickerCost: number;
  initialStock: number;
  restockedTotal: number;
  lowStockThreshold: number;
  countMode: "all" | "active";
  restockHistory: RestockEntry[];
}

const STORAGE_KEY = "saywith_income_inventory_v1";

const DEFAULT_CONFIG: IncomeInventoryConfig = {
  pricePerContent: 35,
  stickerCost: 7,
  initialStock: 20,
  restockedTotal: 0,
  lowStockThreshold: 5,
  countMode: "all",
  restockHistory: [],
};

function formatPeso(amount: number): string {
  return `₱${amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function IncomeAnalyticsTab() {
  const { toast } = useToast();
  const [records, setRecords] = useState<SaywithRecordSummary[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [config, setConfig] = useState<IncomeInventoryConfig>(DEFAULT_CONFIG);
  const [hydrated, setHydrated] = useState(false);

  // Restock input fields
  const [restockQtyInput, setRestockQtyInput] = useState("20");
  const [restockNoteInput, setRestockNoteInput] = useState("");

  // Load persisted config from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<IncomeInventoryConfig>;
        setConfig({
          pricePerContent:
            typeof parsed.pricePerContent === "number" && parsed.pricePerContent >= 0
              ? parsed.pricePerContent
              : DEFAULT_CONFIG.pricePerContent,
          stickerCost:
            typeof parsed.stickerCost === "number" && parsed.stickerCost >= 0
              ? parsed.stickerCost
              : DEFAULT_CONFIG.stickerCost,
          initialStock:
            typeof parsed.initialStock === "number" && parsed.initialStock >= 0
              ? parsed.initialStock
              : DEFAULT_CONFIG.initialStock,
          restockedTotal:
            typeof parsed.restockedTotal === "number" && parsed.restockedTotal >= 0
              ? parsed.restockedTotal
              : 0,
          lowStockThreshold:
            typeof parsed.lowStockThreshold === "number" && parsed.lowStockThreshold >= 0
              ? parsed.lowStockThreshold
              : DEFAULT_CONFIG.lowStockThreshold,
          countMode: parsed.countMode === "active" ? "active" : "all",
          restockHistory: Array.isArray(parsed.restockHistory) ? parsed.restockHistory : [],
        });
      }
    } catch {}
    setHydrated(true);
  }, []);

  // Persist config changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {}
  }, [config, hydrated]);

  // Subscribe to Saywith RTDB records
  useEffect(() => {
    const saywithRef = dbRef(db, "Saywith");
    const unsubscribe = onValue(
      saywithRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const val = snapshot.val() as Record<string, any>;
          const list: SaywithRecordSummary[] = Object.entries(val).map(([id, item]) => ({
            id,
            name: String(item?.name || "Untitled"),
            enabled: Boolean(item?.enabled),
            createdAt: item?.createdAt ? String(item.createdAt) : undefined,
          }));
          setRecords(list);
        } else {
          setRecords([]);
        }
        setLoadingRecords(false);
      },
      () => {
        setLoadingRecords(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleManualRefresh = async () => {
    setLoadingRecords(true);
    try {
      const snapshot = await get(dbRef(db, "Saywith"));
      if (snapshot.exists()) {
        const val = snapshot.val() as Record<string, any>;
        setRecords(
          Object.entries(val).map(([id, item]) => ({
            id,
            name: String(item?.name || "Untitled"),
            enabled: Boolean(item?.enabled),
            createdAt: item?.createdAt ? String(item.createdAt) : undefined,
          }))
        );
      } else {
        setRecords([]);
      }
      toast({ title: "Analytics Refreshed", description: "Synced latest content count from Firebase." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Refresh Failed", description: err?.message || "Could not load records." });
    } finally {
      setLoadingRecords(false);
    }
  };

  // Financial & Inventory Calculations
  const metrics = useMemo(() => {
    const totalCreated = records.length;
    const activeCount = records.filter((r) => r.enabled).length;
    const draftCount = totalCreated - activeCount;

    const billableCount = config.countMode === "active" ? activeCount : totalCreated;
    const grossIncome = billableCount * config.pricePerContent;
    const totalStickerLoss = billableCount * config.stickerCost;
    const netProfit = grossIncome - totalStickerLoss;
    const netPerUnit = config.pricePerContent - config.stickerCost;
    const profitMarginPct = grossIncome > 0 ? (netProfit / grossIncome) * 100 : 0;

    // Sticker stock always tracks total created contents (1 sticker used per created item)
    const totalStockCapacity = config.initialStock + config.restockedTotal;
    const stickersUsed = totalCreated;
    const remainingStock = totalStockCapacity - stickersUsed;
    const stockPercent =
      totalStockCapacity > 0
        ? Math.max(0, Math.min(100, Math.round((remainingStock / totalStockCapacity) * 100)))
        : 0;

    const isOutOfStock = remainingStock <= 0;
    const isLowStock = !isOutOfStock && remainingStock <= config.lowStockThreshold;

    return {
      totalCreated,
      activeCount,
      draftCount,
      billableCount,
      grossIncome,
      totalStickerLoss,
      netProfit,
      netPerUnit,
      profitMarginPct,
      totalStockCapacity,
      stickersUsed,
      remainingStock,
      stockPercent,
      isOutOfStock,
      isLowStock,
    };
  }, [records, config]);

  // Daily / Monthly Chart Series grouped by createdAt date
  const timelineChartData = useMemo(() => {
    const relevant = config.countMode === "active" ? records.filter((r) => r.enabled) : records;
    const grouped = new Map<string, { date: string; count: number; gross: number; loss: number; net: number }>();

    for (const rec of relevant) {
      const dateKey = rec.createdAt ? rec.createdAt.slice(0, 10) : "Unknown";
      const existing = grouped.get(dateKey) || { date: dateKey, count: 0, gross: 0, loss: 0, net: 0 };
      existing.count += 1;
      existing.gross = existing.count * config.pricePerContent;
      existing.loss = existing.count * config.stickerCost;
      existing.net = existing.gross - existing.loss;
      grouped.set(dateKey, existing);
    }

    return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [records, config]);

  const breakdownPieData = useMemo(() => {
    const items = [
      { name: "Net Profit", value: Math.max(0, metrics.netProfit), color: "#10b981" },
      { name: "NFC Sticker Cost", value: Math.max(0, metrics.totalStickerLoss), color: "#f43f5e" },
    ];
    return items.filter((i) => i.value > 0);
  }, [metrics.netProfit, metrics.totalStickerLoss]);

  const handleAddRestock = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseInt(restockQtyInput, 10);
    if (isNaN(qty) || qty <= 0) {
      toast({
        variant: "destructive",
        title: "Invalid Restock Quantity",
        description: "Enter a positive whole number of NFC stickers.",
      });
      return;
    }

    const entry: RestockEntry = {
      id: `rst_${Date.now().toString(36)}`,
      qty,
      addedAt: new Date().toISOString(),
      note: restockNoteInput.trim() || undefined,
    };

    setConfig((prev) => ({
      ...prev,
      restockedTotal: prev.restockedTotal + qty,
      restockHistory: [entry, ...prev.restockHistory].slice(0, 25),
    }));
    setRestockNoteInput("");
    toast({
      variant: "success",
      title: "Stock Added",
      description: `Added +${qty} NFC stickers to total stock.`,
    });
  };

  const handleResetDefaults = () => {
    setConfig(DEFAULT_CONFIG);
    toast({
      title: "Settings Reset",
      description: "Restored ₱35 price, ₱7 sticker cost, 20 pcs initial stock, and 5 pcs warning threshold.",
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            Income Analytics &amp; NFC Sticker Inventory
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Real-time revenue, NFC sticker cost deductions, and stock alerts synced with your created records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, countMode: "all" }))}
              className={`px-2.5 py-1 rounded transition-colors ${
                config.countMode === "all"
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All Content ({metrics.totalCreated})
            </button>
            <button
              type="button"
              onClick={() => setConfig((p) => ({ ...p, countMode: "active" }))}
              className={`px-2.5 py-1 rounded transition-colors ${
                config.countMode === "active"
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Active Only ({metrics.activeCount})
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleManualRefresh}
            disabled={loadingRecords}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRecords ? "animate-spin" : ""}`} />
            Sync
          </Button>
        </div>
      </div>

      {/* Stock Warning Banner */}
      {(metrics.isOutOfStock || metrics.isLowStock) && (
        <div
          role="alert"
          className={`rounded-lg border p-4 flex flex-wrap items-center justify-between gap-3 ${
            metrics.isOutOfStock
              ? "border-destructive/60 bg-destructive/15 text-destructive-foreground"
              : "border-amber-500/50 bg-amber-500/15 text-amber-200"
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                metrics.isOutOfStock ? "text-destructive" : "text-amber-400"
              }`}
            />
            <div className="space-y-0.5">
              <p className="font-semibold text-sm">
                {metrics.isOutOfStock
                  ? "Out of NFC Stickers! Restock Required"
                  : `Low NFC Sticker Stock Warning (${metrics.remainingStock} pcs remaining)`}
              </p>
              <p className="text-xs opacity-90">
                Created contents used {metrics.stickersUsed} of {metrics.totalStockCapacity} total stickers.
                Add restock quantity below to replenish inventory.
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={`font-mono text-xs ${
              metrics.isOutOfStock
                ? "border-destructive text-destructive bg-destructive/10"
                : "border-amber-400 text-amber-300 bg-amber-500/10"
            }`}
          >
            Remaining: {metrics.remainingStock} pcs
          </Badge>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs flex items-center justify-between">
              <span>Gross Income</span>
              <Wallet className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold font-mono text-foreground">
              {formatPeso(metrics.grossIncome)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.billableCount} content &times; {formatPeso(config.pricePerContent)} each
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs flex items-center justify-between">
              <span>NFC Sticker Cost (Loss)</span>
              <TrendingDown className="h-4 w-4 text-rose-400" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold font-mono text-rose-400">
              -{formatPeso(metrics.totalStickerLoss)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {metrics.billableCount} stickers &times; {formatPeso(config.stickerCost)} cost
          </CardContent>
        </Card>

        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs flex items-center justify-between text-emerald-300">
              <span>Net Profit</span>
              <Coins className="h-4 w-4 text-emerald-400" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold font-mono text-emerald-400">
              {formatPeso(metrics.netProfit)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-emerald-300/80">
            {formatPeso(metrics.netPerUnit)} net/item &bull; {metrics.profitMarginPct.toFixed(1)}% margin
          </CardContent>
        </Card>

        <Card
          className={`border-border ${
            metrics.isOutOfStock
              ? "border-destructive/50 bg-destructive/5"
              : metrics.isLowStock
              ? "border-amber-500/40 bg-amber-500/5"
              : ""
          }`}
        >
          <CardHeader className="pb-2">
            <CardDescription className="text-xs flex items-center justify-between">
              <span>NFC Sticker Stock</span>
              <Package className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold font-mono flex items-baseline gap-2">
              <span
                className={
                  metrics.isOutOfStock
                    ? "text-destructive"
                    : metrics.isLowStock
                    ? "text-amber-400"
                    : "text-foreground"
                }
              >
                {metrics.remainingStock} pcs
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                / {metrics.totalStockCapacity} total
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <Progress value={metrics.stockPercent} className="h-1.5" />
            <p className="text-[11px] text-muted-foreground flex items-center justify-between">
              <span>Used: {metrics.stickersUsed} pcs</span>
              <span>Warn at &le; {config.lowStockThreshold} pcs</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Visual Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Card className="border-border xl:col-span-8 min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold">Income, Sticker Cost &amp; Net Profit Trend</CardTitle>
            <CardDescription className="text-xs">
              Grouped by content creation date ({metrics.billableCount} total records)
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72 pt-2">
            {timelineChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground border border-dashed border-border rounded-md">
                No created records found yet to plot.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={timelineChartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#a1a1aa" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#a1a1aa" }}
                    tickFormatter={(v) => `₱${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      borderColor: "#27272a",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(val: any) => formatPeso(Number(val) || 0)}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="gross" name="Gross Income" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="loss" name="Sticker Loss" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="net" name="Net Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="border-border xl:col-span-4 min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-bold">Revenue Breakdown</CardTitle>
            <CardDescription className="text-xs">
              Net Profit vs NFC Sticker Cost ({formatPeso(metrics.grossIncome)} gross)
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72 pt-2 flex flex-col items-center justify-center">
            {breakdownPieData.length === 0 ? (
              <div className="h-full w-full flex items-center justify-center text-xs text-muted-foreground border border-dashed border-border rounded-md">
                No revenue data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={breakdownPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {breakdownPieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#18181b",
                      borderColor: "#27272a",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(val: any) => formatPeso(Number(val) || 0)}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Manual Pricing Thresholds & NFC Restock Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pricing & Threshold Settings */}
        <Card className="border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Settings2 className="h-4 w-4 text-primary" />
                  Pricing &amp; Inventory Thresholds
                </CardTitle>
                <CardDescription className="text-xs">
                  Customize content price, NFC sticker cost, starting stock, and low-stock warning level.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetDefaults}
                className="h-7 px-2 text-xs gap-1 text-muted-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                Defaults
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="price-per-content" className="text-xs">
                Price per Content (₱)
              </Label>
              <Input
                id="price-per-content"
                type="number"
                min={0}
                step="0.5"
                value={config.pricePerContent}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    pricePerContent: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="font-mono h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sticker-cost" className="text-xs">
                NFC Sticker Cost / Loss (₱)
              </Label>
              <Input
                id="sticker-cost"
                type="number"
                min={0}
                step="0.5"
                value={config.stickerCost}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    stickerCost: Math.max(0, parseFloat(e.target.value) || 0),
                  }))
                }
                className="font-mono h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="initial-stock" className="text-xs">
                First / Initial Stock (pcs)
              </Label>
              <Input
                id="initial-stock"
                type="number"
                min={0}
                step={1}
                value={config.initialStock}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    initialStock: Math.max(0, parseInt(e.target.value, 10) || 0),
                  }))
                }
                className="font-mono h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="low-stock-threshold" className="text-xs">
                Restock Warning At (&le; pcs)
              </Label>
              <Input
                id="low-stock-threshold"
                type="number"
                min={0}
                step={1}
                value={config.lowStockThreshold}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    lowStockThreshold: Math.max(0, parseInt(e.target.value, 10) || 0),
                  }))
                }
                className="font-mono h-9"
              />
            </div>
          </CardContent>
        </Card>

        {/* Restock Input & History */}
        <Card className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" />
              Restock NFC Stickers
            </CardTitle>
            <CardDescription className="text-xs">
              Total Capacity = {config.initialStock} initial + {config.restockedTotal} restocked ={" "}
              <strong className="text-foreground">{metrics.totalStockCapacity} pcs</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddRestock} className="flex flex-col sm:flex-row gap-2">
              <Input
                type="number"
                min={1}
                step={1}
                value={restockQtyInput}
                onChange={(e) => setRestockQtyInput(e.target.value)}
                placeholder="Qty (pcs)"
                aria-label="Restock quantity in pieces"
                className="font-mono h-9 sm:w-28"
              />
              <Input
                type="text"
                value={restockNoteInput}
                onChange={(e) => setRestockNoteInput(e.target.value)}
                placeholder="Optional note (e.g. Batch #2 Shopee)"
                aria-label="Optional restock note"
                className="h-9 flex-1"
              />
              <Button type="submit" size="sm" className="h-9 gap-1.5 shrink-0">
                <Plus className="h-4 w-4" />
                Add Restock
              </Button>
            </form>

            {config.restockHistory.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5 font-medium">
                    <History className="h-3.5 w-3.5" />
                    Recent Restocks
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({ ...p, restockedTotal: 0, restockHistory: [] }))
                    }
                    className="text-[11px] hover:text-destructive"
                  >
                    Clear Restocks
                  </button>
                </div>
                <ul className="max-h-32 overflow-y-auto overscroll-contain space-y-1 pr-1">
                  {config.restockHistory.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-xs rounded border border-border bg-muted/20 px-2.5 py-1.5"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="font-mono font-semibold text-emerald-400">+{item.qty} pcs</span>
                        {item.note && (
                          <span className="text-muted-foreground truncate">{item.note}</span>
                        )}
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0 ml-2">
                        {new Date(item.addedAt).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">
                No restocks added yet. Starting with {config.initialStock} pcs initial stock.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
