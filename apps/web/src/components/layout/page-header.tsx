/** VenRuta's navy page header: the title, a line under it and an optional slot on the right. */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-navy p-5 text-white">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="text-sm text-white/80">{subtitle}</p> : null}
      </div>
      {children}
    </header>
  );
}

/** The navy title band of any panel page (every role), for pages whose subtitle sits below it. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="rounded-xl bg-navy px-5 py-4 text-2xl font-semibold tracking-tight text-white">
      {children}
    </h1>
  );
}
