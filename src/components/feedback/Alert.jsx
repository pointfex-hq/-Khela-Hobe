import React, { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCheckCircle,
  faTriangleExclamation,
  faCircleExclamation,
  faInfoCircle,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';

export const Alert = ({
  variant = 'info',
  title,
  children,
  dismissible = false,
  onDismiss,
  className = '',
}) => {
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const handleDismiss = () => {
    setVisible(false);
    if (onDismiss) onDismiss();
  };

  const variantStyles = {
    info: {
      container: 'bg-primary/15 border-[#156338]/30 dark:bg-primary/10 dark:border-primary/30 text-light-on-background dark:text-dark-on-background',
      icon: faInfoCircle,
      iconColor: 'text-[#156338] dark:text-primary',
    },
    success: {
      container: 'bg-emerald-500/12 border-emerald-600/30 dark:bg-success/10 dark:border-success/30 text-light-on-background dark:text-dark-on-background',
      icon: faCheckCircle,
      iconColor: 'text-emerald-700 dark:text-success',
    },
    warning: {
      container: 'bg-amber-500/15 border-amber-600/35 dark:bg-warning/10 dark:border-warning/30 text-light-on-background dark:text-dark-on-background',
      icon: faTriangleExclamation,
      iconColor: 'text-amber-700 dark:text-warning',
    },
    error: {
      container: 'bg-error/12 border-error/35 text-light-on-background dark:text-dark-on-background',
      icon: faCircleExclamation,
      iconColor: 'text-red-700 dark:text-error',
    },
  };

  const style = variantStyles[variant] || variantStyles.info;

  return (
    <div
      role="alert"
      className={`
        rounded-lg border p-4 flex items-start gap-3 transition-surface
        ${style.container} ${className}
      `}
    >
      <FontAwesomeIcon icon={style.icon} className={`text-base shrink-0 mt-0.5 ${style.iconColor}`} />

      <div className="flex-1 min-w-0">
        {title && (
          <h4 className="font-headline text-sm font-bold leading-snug">
            {title}
          </h4>
        )}
        <div className="font-body text-xs sm:text-sm text-light-on-surface/85 dark:text-dark-muted mt-0.5">
          {children}
        </div>
      </div>

      {dismissible && (
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss alert"
          className="shrink-0 p-1 text-light-muted dark:text-dark-muted hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors rounded"
        >
          <FontAwesomeIcon icon={faXmark} className="text-xs" />
        </button>
      )}
    </div>
  );
};

export default Alert;
