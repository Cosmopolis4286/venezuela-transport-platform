/** Inner pages of the public website: a centred column under the header. */
export default function InnerLayout({ children }: LayoutProps<'/[lang]'>) {
  return <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-16">{children}</div>;
}
