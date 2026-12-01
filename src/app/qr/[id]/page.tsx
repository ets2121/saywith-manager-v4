import QrArtStudio from "@/components/QrArtStudio";

export default async function QrPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;

  return (
    <div className="flex min-h-screen w-full flex-col items-center bg-background text-foreground p-4 md:p-8">
      <main className="w-full max-w-4xl">
        <QrArtStudio id={resolvedParams.id} />
      </main>
    </div>
  );
}
