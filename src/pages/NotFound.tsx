import React from 'react';
import { Link } from '../lib/router';

export const NotFound: React.FC = () => {
  return (
    <div className="space-y-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">404 — Page not found</h1>
      <p className="text-muted">The page you requested does not exist.</p>
      <p>
        <Link to="/">Return home</Link>
      </p>
    </div>
  );
};
