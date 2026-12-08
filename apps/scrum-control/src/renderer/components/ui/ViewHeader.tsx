/** The title row at the top of a view: title, an optional subtitle, tools (buttons, search) on the right. */

export function ViewHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** The tools, right-aligned: filters, search, buttons. */
  children?: React.ReactNode;
}): React.JSX.Element {
  return (
    <header className="view-header">
      <div className="view-text">
        <h1 className="view-title">{title}</h1>
        {subtitle !== undefined && subtitle !== null && <div className="view-sub">{subtitle}</div>}
      </div>
      {children !== undefined && <div className="view-tools">{children}</div>}
    </header>
  );
}
