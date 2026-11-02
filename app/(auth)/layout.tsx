export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 grid justify-items-center gap-3 text-center">
          <img src="/icon.svg" alt="" className="size-16 rounded-2xl shadow-sm" />
          <div>
            <p className="text-3xl font-extrabold tracking-tight">Magic Flow</p>
            <p className="mt-1 text-xs font-semibold tracking-[0.2em] text-muted-foreground">BID. BUILD. BILL. BETTER.</p>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}
