"use client";

import { useRef, useState } from "react";
import { Eye, Loader2, Trash2, Upload } from "lucide-react";
import { getApiBaseUrl, uploadService } from "@/services/apiClient";
import {
  isPdfResumeCandidate,
  validateResumeFile,
} from "@/features/applications/applicationQuestionsHelper.mjs";

export default function ResumeManager({ resumeUrl, onUploaded }) {
  const fileInputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");

  const hasLegacyNonPdf = Boolean(resumeUrl && !isPdfResumeCandidate(resumeUrl));

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validation = validateResumeFile(file);
    if (!validation.isValid) {
      setError(validation.error);
      return;
    }

    setError("");
    setStatusMessage("");
    setUploading(true);
    try {
      const response = await uploadService.uploadResume(file, { scope: "profile" });
      const uploadedUrl = response?.data?.url || response?.url;
      if (!uploadedUrl) {
        throw new Error("The upload completed without returning a resume link.");
      }
      onUploaded(uploadedUrl, response?.data);
      setStatusMessage("Resume uploaded successfully.");
    } catch (uploadError) {
      setError(uploadError.message || "Resume upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const handleView = async () => {
    setError("");
    if (/^https?:\/\//i.test(String(resumeUrl || "").trim())) {
      window.open(String(resumeUrl).trim(), "_blank", "noopener,noreferrer");
      return;
    }
    setViewing(true);
    try {
      let blob;
      try {
        blob = await uploadService.downloadResume(resumeUrl);
      } catch {
        const apiRoot = getApiBaseUrl().replace(/\/api\/?$/, "");
        const fileUrl = new URL(resumeUrl, `${apiRoot}/`);
        const response = await fetch(fileUrl);
        if (!response.ok) {
          throw new Error(`Unable to open resume (HTTP ${response.status}).`);
        }
        blob = await response.blob();
      }
      const objectUrl = URL.createObjectURL(blob);
      const opened = window.open(objectUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = "resume.pdf";
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (viewError) {
      setError(viewError.message || "Unable to open resume. Please try again.");
    } finally {
      setViewing(false);
    }
  };

  const handleDelete = async () => {
    setError("");
    setStatusMessage("");
    setDeleting(true);
    try {
      const res = await uploadService.deleteResume();
      onUploaded("", res?.data);
      setStatusMessage("Resume deleted from storage.");
    } catch (deleteError) {
      setError(deleteError.message || "Failed to delete resume. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          onChange={handleFileChange}
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a PDF resume file"
        />

        {resumeUrl ? (
          <>
            <button
              id="view-resume-btn"
              type="button"
              onClick={handleView}
              disabled={viewing || uploading || deleting}
              className="px-4 py-2 rounded-lg bg-[#4B9C93] text-white text-sm font-semibold hover:bg-[#3d867e] transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait flex items-center gap-1.5 shadow-sm shadow-[#4B9C93]/20"
            >
              {viewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              {viewing ? "Opening..." : "View"}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || deleting}
              className="px-4 py-2 rounded-lg border border-[#4B9C93] text-[#4B9C93] text-sm font-semibold hover:bg-[#4B9C93]/5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait flex items-center gap-1.5"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploading ? "Uploading..." : "Change"}
            </button>
            <button
              id="delete-resume-btn"
              type="button"
              onClick={handleDelete}
              disabled={deleting || uploading}
              className="px-4 py-2 rounded-lg border border-red-200 text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait flex items-center gap-1.5"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="px-4 py-2 rounded-lg border border-[#4B9C93] text-[#4B9C93] text-sm font-semibold hover:bg-[#4B9C93]/5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait flex items-center gap-1.5"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploading ? "Uploading..." : "Add Resume"}
            </button>
            <span className="text-xs text-gray-500 font-medium">
              PDF only • Max 5 MB
            </span>
          </>
        )}
      </div>

      {uploading && (
        <p role="status" className="text-xs text-[#4B9C93] font-medium flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Uploading resume to storage...
        </p>
      )}

      {!uploading && statusMessage && (
        <p role="status" className="text-xs text-emerald-700 font-medium">
          {statusMessage}
        </p>
      )}

      {hasLegacyNonPdf && (
        <p className="text-xs text-amber-700">
          Your current saved file is a legacy non-PDF resume. It remains viewable here, but new internship applications require a PDF resume.
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-600 font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
