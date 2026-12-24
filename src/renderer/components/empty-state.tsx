import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** What a screen without content says, and what can be done about it. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  actions,
  size = 'small',
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  size?: 'small' | 'large';
}) {
  return (
    <div className="empty-state" data-size={size}>
      <span className="empty-state-icon">
        <Icon
          size={size === 'large' ? 28 : 20}
          strokeWidth={1.4}
          aria-hidden="true"
        />
      </span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="empty-state-actions">{actions}</div>}
    </div>
  );
}
