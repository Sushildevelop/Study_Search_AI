"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { libraryApi } from "@/lib/admin/api";
import type { NCERTBook, NewBook } from "@/lib/admin/types";
import { ApiError, errorMessage } from "@/lib/api/errors";

const EMPTY: NewBook = { name: "", code: "", class_level: 10, subject: "", language: "en", version: "", edition: "", description: "" };

export function AddBookDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (book: NCERTBook) => void }) {
  const [form, setForm] = useState<NewBook>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof NewBook>(key: K, value: NewBook[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const book = await libraryApi.createBook({
        ...form,
        name: form.name.trim(),
        code: form.code.trim(),
        subject: form.subject.trim(),
        version: form.version.trim(),
        edition: form.edition?.trim() || undefined,
        description: form.description?.trim() || undefined,
      });
      onCreated(book);
      setForm(EMPTY);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setError("A book with this code and version already exists.");
      else if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setFieldErrors(err.fieldErrors);
      else setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} locked={saving} title="Add an NCERT book" className="!max-w-xl">
      <form onSubmit={submit} className="space-y-3.5 p-6 pt-4">
        <p className="text-sm text-slate-400">Create the book first, then upload its PDF from the library. A new version of an existing book uses the same code with a new version.</p>
        {error && <Alert tone="error">{error}</Alert>}
        <TextField label="Book name" value={form.name} onChange={(event) => set("name", event.target.value)} error={fieldErrors.name} placeholder="Science — Textbook for Class X" required minLength={2} maxLength={200} data-autofocus />
        <div className="grid gap-3.5 sm:grid-cols-2">
          <TextField label="Code" value={form.code} onChange={(event) => set("code", event.target.value)} error={fieldErrors.code} placeholder="jesc1" required minLength={2} maxLength={80} />
          <TextField label="Version" value={form.version} onChange={(event) => set("version", event.target.value)} error={fieldErrors.version} placeholder="2024-25" required maxLength={50} />
          <TextField label="Subject" value={form.subject} onChange={(event) => set("subject", event.target.value)} error={fieldErrors.subject} placeholder="Science" required minLength={2} maxLength={100} />
          <TextField label="Edition (optional)" value={form.edition ?? ""} onChange={(event) => set("edition", event.target.value)} maxLength={50} />
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-300">Class</span>
            <select value={form.class_level} onChange={(event) => set("class_level", Number(event.target.value))} className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-cyan-300/40">
              {Array.from({ length: 12 }, (_, index) => index + 1).map((level) => <option key={level} value={level} className="bg-slate-900">Class {level}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-300">Medium</span>
            <select value={form.language} onChange={(event) => set("language", event.target.value as NewBook["language"])} className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-cyan-300/40">
              <option value="en" className="bg-slate-900">English</option>
              <option value="hi" className="bg-slate-900">Hindi</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}>Create book</Button>
        </div>
      </form>
    </Modal>
  );
}
