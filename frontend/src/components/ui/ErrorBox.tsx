import { ApiError } from '../../api/client';

export function ErrorBox({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : 'Something went wrong';
  const code = error instanceof ApiError ? error.code : null;
  return (
    <div className="alert" role="alert">
      {message}
      {code && <span className="mono muted"> ({code})</span>}
    </div>
  );
}
