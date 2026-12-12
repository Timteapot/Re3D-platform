import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";

import { ActionArrow } from "../components/ActionArrow";
import { BrandSignature } from "../components/BrandSignature";
import "./access-page.css";

interface AccessSheetProps {
  display: string;
  title: string;
  description: string;
  illustration?: ReactNode;
  children: ReactNode;
}

export function AccessSheet({ display, title, description, illustration, children }: AccessSheetProps) {
  return (
    <main className="access-page">
      <div className="access-sheet">
        <header className="access-masthead">
          <span className="brand"><BrandSignature /></span>
          <Link className="access-home" to="/"><span aria-hidden="true">←</span> 返回首页</Link>
        </header>
        {illustration}
        <div className="access-intro">
          <div className="access-title" data-route-reveal="title">
            <span className="access-display" lang="en" aria-hidden="true">{display}</span>
            <h1 id="access-heading">{title}</h1>
          </div>
          <p data-route-reveal="lead">{description}</p>
        </div>
        {children}
      </div>
    </main>
  );
}

interface AccessFieldProps extends ComponentProps<"input"> {
  id: string;
  label: string;
  hint?: string;
  action?: ReactNode;
}

export function AccessField({ id, label, hint, action, ...input }: AccessFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="access-field">
      <div className="access-field-label">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <input id={id} required aria-describedby={hintId} {...input} />
      {hint && <p className="field-hint" id={hintId}>{hint}</p>}
    </div>
  );
}

export function AccessSubmit({ submitting, children }: { submitting: boolean; children: string }) {
  return (
    <button className="button primary access-submit" type="submit" disabled={submitting}>
      {children}
      <ActionArrow />
    </button>
  );
}

export function AccessSwitch({ prompt, to, label }: { prompt?: string; to: string; label: string }) {
  return (
    <p className="access-switch">
      {prompt}
      <Link to={to}>{label} <span aria-hidden="true">↗</span></Link>
    </p>
  );
}
