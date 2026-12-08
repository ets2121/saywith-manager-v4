"use client";

import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreateForm } from "@/components/CreateForm";
import { EditForm } from "@/components/EditForm";
import QrArtStudio from "@/components/QrArtStudio";
import { ToolsResourcesTab } from "@/components/ToolsResourcesTab";
import { FactoryTab, type FactoryTransferPayload } from "@/components/FactoryTab";
import { ConnectionTestDialog } from "@/components/ConnectionTestDialog";
import { GeneratedUrlSettingsDialog } from "@/components/GeneratedUrlSettingsDialog";
import { RootPathSettingsDialog } from "@/components/RootPathSettingsDialog";
import { useGeneratedBaseUrl } from "@/lib/baseUrlSettings";
import { useRootPath } from "@/lib/rootPathSettings";
import { SayWithLogo } from "@/components/SayWithLogo";
import { LockScreen } from "@/components/LockScreen";
import { AutoUpdateBanner } from "@/components/AutoUpdateBanner";
import { Badge } from "@/components/ui/badge";
import packageJson from "../../package.json";
import { FilePlus2, Edit, QrCode, Wrench, Factory, Settings, Server, Database, Cloud, HardDrive, Sparkles, Link2, FolderOpen, Volume2, VolumeX } from "lucide-react";
import { getNotificationVolume, setNotificationVolume, playToastSound } from "@/lib/toastSounds";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

export type StorageProvider = "firebase" | "github" | "r2" | "local";

export default function Home() {
  const [mounted, setMounted] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [storageProvider, setStorageProvider] = useState<StorageProvider>("r2");
  const [activeTab, setActiveTab] = useState("factory");
  const [selectedQrId, setSelectedQrId] = useState("");
  const [selectedQrUrl, setSelectedQrUrl] = useState("");
  const [selectedQrContentName, setSelectedQrContentName] = useState("");
  const [urlSettingsOpen, setUrlSettingsOpen] = useState(false);
  const [rootPathSettingsOpen, setRootPathSettingsOpen] = useState(false);
  const [createPrefill, setCreatePrefill] = useState<FactoryTransferPayload | null>(null);
  const [notifVolume, setNotifVolume] = useState<number>(80);
  const { baseUrl, buildUrl } = useGeneratedBaseUrl();
  const { rootPath } = useRootPath();

  useEffect(() => {
    setMounted(true);
    setNotifVolume(getNotificationVolume());
    if ("serviceWorker" in navigator) {
      const isElectronOrLocal =
        Boolean((window as unknown as { electronAPI?: { isElectron?: boolean } }).electronAPI?.isElectron) ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";

      if (isElectronOrLocal) {
        // Electron / localhost runs a local Next.js server; unregister any stale SW & caches
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const reg of registrations) {
            reg.unregister();
          }
        });
        if ("caches" in window) {
          caches.keys().then((names) => {
            for (const name of names) {
              if (name.startsWith("saywith-manager-cache")) {
                caches.delete(name);
              }
            }
          });
        }
      } else {
        window.addEventListener("load", () => {
          navigator.serviceWorker
            .register("/sw.js")
            .then((registration) => {
              console.log("SW registered: ", registration);
            })
            .catch((registrationError) => {
              console.log("SW registration failed: ", registrationError);
            });
        });
      }
    }

    const savedProvider = localStorage.getItem("storageProvider") as StorageProvider;
    if (savedProvider && ["firebase", "github", "r2", "local"].includes(savedProvider)) {
      setStorageProvider(savedProvider);
    } else {
      setStorageProvider("r2");
      localStorage.setItem("storageProvider", "r2");
    }
  }, []);

  const handleProviderChange = (provider: string) => {
    if (provider === "firebase" || provider === "github" || provider === "r2" || provider === "local") {
      const newProvider = provider as StorageProvider;
      setStorageProvider(newProvider);
      localStorage.setItem("storageProvider", newProvider);
    }
  };

  const handleOpenQrForId = (id: string, contentName?: string) => {
    const fullUrl = buildUrl(id);
    setSelectedQrId(id);
    setSelectedQrUrl(fullUrl);
    setSelectedQrContentName(contentName || "");
    setActiveTab("qr");
  };

  if (!mounted) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background" suppressHydrationWarning>
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!isUnlocked) {
    return <LockScreen onUnlock={() => setIsUnlocked(true)} />;
  }

  const getProviderLabel = () => {
    switch (storageProvider) {
      case "firebase":
        return "Firebase";
      case "r2":
        return "Cloudflare R2";
      case "github":
        return "GitHub";
      case "local":
        return "Local Disk";
      default:
        return "Storage";
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center bg-background text-foreground">
      <AutoUpdateBanner />
      <main className="flex flex-1 w-full flex-col items-center justify-start px-4 py-4 sm:px-6 md:py-6 lg:px-8">
        <header className="w-full mb-8 text-center relative flex flex-col items-center">
          <div className="w-full flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <SayWithLogo className="h-8 w-auto" />
              <span className="font-bold text-lg hidden sm:inline-block">SayWith Suite</span>
              <Badge
                variant="outline"
                className="text-[11px] font-mono px-2 py-0.5 border-primary/40 text-primary bg-primary/10"
              >
                v{packageJson.version}
              </Badge>
            </div>

            <div className="flex items-center gap-2">
              <ConnectionTestDialog />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-2 border-border text-foreground">
                    <Settings className="h-4 w-4" />
                    <span className="hidden sm:inline-block">{getProviderLabel()}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56" align="end">
                  <DropdownMenuLabel>Storage Provider</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={storageProvider} onValueChange={handleProviderChange}>
                    <DropdownMenuRadioItem value="firebase">
                      <Database className="mr-2 h-4 w-4 text-orange-400" />
                      <span>Firebase Storage</span>
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="r2">
                      <Cloud className="mr-2 h-4 w-4 text-sky-400" />
                      <span>Cloudflare R2</span>
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="github">
                      <Server className="mr-2 h-4 w-4 text-emerald-400" />
                      <span>GitHub Storage</span>
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="local">
                      <HardDrive className="mr-2 h-4 w-4 text-purple-400" />
                      <span>Local Disk Storage</span>
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Generated Link Base URL</DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => setUrlSettingsOpen(true)}
                    className="flex flex-col items-start gap-0.5 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <Link2 className="h-4 w-4 text-primary" />
                      Change Base URL...
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground truncate max-w-[195px] pl-6">
                      {baseUrl}
                    </span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Default Root Folder Path</DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => setRootPathSettingsOpen(true)}
                    className="flex flex-col items-start gap-0.5 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <FolderOpen className="h-4 w-4 text-primary" />
                      Set Root Folder...
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground truncate max-w-[195px] pl-6">
                      {rootPath || "Not set yet"}
                    </span>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Notification Sound</DropdownMenuLabel>
                  <div
                    className="px-2 py-1.5 space-y-2"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = notifVolume > 0 ? 0 : 80;
                          setNotificationVolume(next);
                          setNotifVolume(next);
                          if (next > 0) playToastSound("success", next);
                        }}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                        title={notifVolume > 0 ? "Mute notifications" : "Unmute notifications"}
                      >
                        {notifVolume === 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-destructive" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-primary" />
                        )}
                        <span className="font-mono">{notifVolume === 0 ? "Muted" : `${notifVolume}%`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => playToastSound("success", notifVolume)}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Test
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={notifVolume}
                      onChange={(e) => {
                        const v = setNotificationVolume(Number(e.target.value));
                        setNotifVolume(v);
                      }}
                      onMouseUp={() => playToastSound("default", notifVolume)}
                      onTouchEnd={() => playToastSound("default", notifVolume)}
                      aria-label="Notification sound volume"
                      className="w-full h-1.5 accent-primary cursor-pointer"
                    />
                  </div>

                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      if (typeof window !== "undefined" && window.electronAPI?.checkForUpdates) {
                        window.electronAPI.checkForUpdates();
                      }
                    }}
                    className="gap-2 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span>Check for Updates</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-primary">
            Media &amp; QR Studio
          </h1>
          <p className="text-muted-foreground mt-2 text-sm sm:text-base">
            Unified local studio: create, edit, synchronize audio/SRT, and generate artistic QR codes.
          </p>
        </header>

        <Tabs
          value={activeTab}
          onValueChange={(val) => {
            setActiveTab(val);
            if (typeof document !== "undefined") {
              requestAnimationFrame(() => {
                const activeEl = document.querySelector(`[role="tab"][data-state="active"]`);
                activeEl?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
              });
            }
          }}
          className="w-full"
        >
          <div className="sticky top-0 z-30 -mx-2 px-2 py-2 bg-background/95 backdrop-blur-md border-b border-border/50">
            <TabsList
              aria-label="Studio workspace sections"
              className="flex w-full flex-nowrap overflow-x-auto justify-start sm:grid sm:grid-cols-5 bg-muted/50 p-1 gap-1"
            >
              <TabsTrigger
                value="factory"
                className="relative flex-none sm:flex-1 whitespace-nowrap gap-2 pb-2 after:content-[''] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-transparent data-[state=active]:after:border-primary"
              >
                <Factory className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Factory</span>
              </TabsTrigger>
              <TabsTrigger
                value="create"
                className="relative flex-none sm:flex-1 whitespace-nowrap gap-2 pb-2 after:content-[''] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-transparent data-[state=active]:after:border-primary"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>Create New</span>
              </TabsTrigger>
              <TabsTrigger
                value="qr"
                className="relative flex-none sm:flex-1 whitespace-nowrap gap-2 pb-2 after:content-[''] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-transparent data-[state=active]:after:border-primary"
              >
                <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>QR Art Studio</span>
              </TabsTrigger>
              <TabsTrigger
                value="edit"
                className="relative flex-none sm:flex-1 whitespace-nowrap gap-2 pb-2 after:content-[''] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-transparent data-[state=active]:after:border-primary"
              >
                <Edit className="h-4 w-4" aria-hidden="true" />
                <span>Edit Existing</span>
              </TabsTrigger>
              <TabsTrigger
                value="tools"
                className="relative flex-none sm:flex-1 whitespace-nowrap gap-2 pb-2 after:content-[''] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-transparent data-[state=active]:after:border-primary"
              >
                <Wrench className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Tools</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="factory" className="mt-6">
            <FactoryTab
              onSendToCreate={(payload) => {
                setCreatePrefill(payload);
                setActiveTab("create");
              }}
            />
          </TabsContent>

          <TabsContent value="create" className="mt-6">
            <CreateForm
              storageProvider={storageProvider}
              onOpenQr={handleOpenQrForId}
              prefillData={createPrefill}
              onPrefillConsumed={() => setCreatePrefill(null)}
            />
          </TabsContent>

          <TabsContent value="qr" className="mt-6">
            <QrArtStudio qrId={selectedQrUrl} id={selectedQrId} contentName={selectedQrContentName} />
          </TabsContent>

          <TabsContent value="edit" className="mt-6">
            <EditForm onOpenQr={handleOpenQrForId} />
          </TabsContent>

          <TabsContent value="tools" className="mt-6">
            <ToolsResourcesTab />
          </TabsContent>
        </Tabs>
      </main>

      <footer className="w-full text-center p-4 text-sm text-muted-foreground border-t border-border mt-8">
        &copy; {new Date().getFullYear()} SayWith System &bull; Local Standalone Server
      </footer>

      <GeneratedUrlSettingsDialog
        open={urlSettingsOpen}
        onOpenChange={setUrlSettingsOpen}
      />

      <RootPathSettingsDialog
        open={rootPathSettingsOpen}
        onOpenChange={setRootPathSettingsOpen}
      />
    </div>
  );
}
