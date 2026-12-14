'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, UploadCloud } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StudioNav } from '@/components/StudioNav';

interface ProcessingJob {
  id: string;
  title_name: string;
  original_filename: string;
  job_type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  error_message: string | null;
  created_at: string;
}

function UploadsContent() {
  const searchParams = useSearchParams();
  const { user, isStaff } = useAuth();
  const qc = useQueryClient();

  const [selectedTitleId, setSelectedTitleId] = useState(searchParams.get('titleId') ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const titlesQuery = useQuery({
    queryKey: ['studio-titles-upload'],
    enabled: Boolean(user && isStaff),
    queryFn: () => apiFetch<{ items: Array<{ id: string; title: string }> }>('/catalog/titles?limit=50')
  });

  const jobsQuery = useQuery({
    queryKey: ['studio-jobs'],
    enabled: Boolean(user && isStaff),
    refetchInterval: 5000,
    queryFn: () => apiFetch<{ jobs: ProcessingJob[] }>('/media/jobs')
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file || !selectedTitleId) throw new Error('Select a title and media file');
      const fd = new FormData();
      fd.append('titleId', selectedTitleId);
      fd.append('file', file);
      fd.append('idempotencyKey', `studio_up_${selectedTitleId}_${file.name}_${file.size}`);
      return apiFetch('/media/upload', { method: 'POST', body: fd });
    },
    onSuccess: () => {
      setFile(null);
      setStatusMsg('Media uploaded and queued for validation & rendition processing.');
      void qc.invalidateQueries({ queryKey: ['studio-jobs'] });
    },
    onError: (err) => setStatusMsg(err instanceof ApiError ? err.message : 'Upload failed')
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/media/jobs/${jobId}/retry`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['studio-jobs'] })
  });

  return (
    <div>
      <StudioNav />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Media Uploads & Processing Queue</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Ingest master video files, generate adaptive renditions, and recover failed jobs
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            uploadMutation.mutate();
          }}
          className="rounded-2xl border border-white/10 bg-[#111319] p-6 grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-4 items-end"
        >
          <div>
            <label className="block text-xs text-[#9CA3AF] mb-1.5">Target Catalog Title</label>
            <select
              required
              value={selectedTitleId}
              onChange={(e) => setSelectedTitleId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="">Choose a title...</option>
              {(titlesQuery.data?.items ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#9CA3AF] mb-1.5">Master File (MP4 / WebM / MOV)</label>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-[#D1D5DB]"
            />
          </div>
          <button
            type="submit"
            disabled={uploadMutation.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-5 py-2.5 text-sm font-semibold text-white"
          >
            <UploadCloud className="h-4 w-4" />
            {uploadMutation.isPending ? 'Uploading...' : 'Upload & Process'}
          </button>
        </form>

        {statusMsg && (
          <div className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm text-[#F4F2ED]">
            {statusMsg}
          </div>
        )}

        <div className="rounded-2xl border border-white/10 bg-[#111319] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#0D0F14] text-xs uppercase text-[#9CA3AF]">
                <tr>
                  <th className="px-5 py-3.5">Title</th>
                  <th className="px-4 py-3.5">Source File</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Attempts</th>
                  <th className="px-4 py-3.5">Diagnostics</th>
                  <th className="px-5 py-3.5 text-right">Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(jobsQuery.data?.jobs ?? []).map((j) => (
                  <tr key={j.id}>
                    <td className="px-5 py-3.5 font-medium text-white">{j.title_name}</td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-[#9CA3AF]">{j.original_filename}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                          j.status === 'completed'
                            ? 'bg-[#10B981]/15 text-[#34D399]'
                            : j.status === 'failed' || j.status === 'dead_letter'
                              ? 'bg-[#E5382B]/15 text-[#FCA5A5]'
                              : 'bg-[#F59E0B]/15 text-[#FBBF24]'
                        }`}
                      >
                        {j.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-white">
                      {j.attempts}/{j.max_attempts}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#9CA3AF] max-w-xs truncate">
                      {j.error_message || 'Healthy'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {(j.status === 'failed' || j.status === 'dead_letter') && (
                        <button
                          type="button"
                          onClick={() => retryMutation.mutate(j.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E5382B] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <RefreshCw className="h-3 w-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function StudioUploadsPage() {
  return (
    <Suspense fallback={<div className="p-10 text-[#9CA3AF]">Loading pipeline...</div>}>
      <UploadsContent />
    </Suspense>
  );
}
