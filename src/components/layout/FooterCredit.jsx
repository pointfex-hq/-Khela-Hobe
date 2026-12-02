import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFacebook } from '@fortawesome/free-brands-svg-icons';

const creditLinkClass =
  'inline-flex items-center gap-1.5 rounded font-semibold transition-colors hover:text-light-on-background hover:no-underline focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-dark-on-background';

export default function FooterCredit() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-body text-xs text-light-muted dark:text-dark-muted">
      <p>© 2026 Khelahobe. All rights reserved.</p>
      <p className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span>Made by</span>
        <a href="https://www.pointfex.com/" className={creditLinkClass}>
          <img
            src="https://quantum-tech.pointfex.com/assets/pointfex-LxZUdAcJ.jpg"
            alt=""
            width="24"
            height="24"
            className="size-6 rounded object-contain"
          />
          Pointfex
        </a>
        <span aria-hidden="true" className="mx-0.5">·</span>
        <a
          href="https://www.facebook.com/pointfexsolution"
          aria-label="Pointfex on Facebook"
          className={creditLinkClass}
        >
          <FontAwesomeIcon icon={faFacebook} className="text-sm" aria-hidden="true" />
          Facebook
        </a>
      </p>
    </div>
  );
}
