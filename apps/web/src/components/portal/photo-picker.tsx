'use client';

import { Camera } from 'lucide-react';
import { useEffect, useState } from 'react';

/**
 * The file field of the profile photo with a round preview of the chosen picture before it is
 * uploaded. The type is checked again by the API by content; this only avoids a wasted upload.
 */
export function PhotoPicker({ initials }: { initials: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        aria-hidden
        className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-sm font-semibold text-muted-foreground"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
          <img src={preview} alt="" className="h-full w-full object-cover" />
        ) : (
          initials || <Camera className="h-5 w-5" />
        )}
      </span>
      <div className="flex flex-col gap-1">
        <input
          id="profilePhoto"
          name="file"
          type="file"
          accept="image/jpeg,image/png"
          required
          className="max-w-xs text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-muted"
          onChange={(event) => {
            const file = event.target.files?.[0];
            setPreview(null);
            setProblem(null);
            if (!file) return;
            if (!['image/jpeg', 'image/png'].includes(file.type)) {
              setProblem('Elige una foto JPG o PNG.');
              event.target.value = '';
              return;
            }
            setPreview(URL.createObjectURL(file));
          }}
        />
        {problem ? (
          <span role="alert" className="text-xs text-destructive">
            {problem}
          </span>
        ) : null}
      </div>
    </div>
  );
}
