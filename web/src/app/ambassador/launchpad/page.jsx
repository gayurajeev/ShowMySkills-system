"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Rocket,
  Plus,
  Pencil,
  Trash2,
  Search,
  ExternalLink,
  Briefcase,
  ArrowLeftRight,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { useDialog } from "@/context/DialogContext";
import { useAuth } from "@/hooks/useAuth";
import { switchPortal, launchpadService, internshipService } from "@/services/apiClient";
import {
  LAUNCHPAD_DISCIPLINES,
  LAUNCHPAD_DURATIONS,
  LAUNCHPAD_STIPEND_TYPES,
  LAUNCHPAD_WORK_MODES,
} from "@/features/launchpad/launchpadFilters.mjs";

const EMPTY_LAUNCHPAD_FORM = {
  position: "",
  company: "",
  oneLiner: "",
  location: "",
  stipend: "",
  duration: "",
  disciplines: [],
  workMode: "Remote",
  stipendType: "Paid",
  batchYear: "",
  applyUrl: "",
  skills: "",
  about: "",
  perks: "",
  logoType: "generic",
  featured: false,
  isVerified: true,
};

const EMPTY_INTERNSHIP_FORM = {
  title: "",
  company: "",
  location: "",
  mode: "Remote",
  duration: "3 months",
  stipend: "15000",
  skills: "",
  description: "",
  applicationDeadline: "",
};

export default function AmbassadorLaunchpadPage() {
  const dialog = useDialog();
  const { user, authResolved } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("external"); // "external" | "site"

  const [launchpadItems, setLaunchpadItems] = useState([]);
  const [siteInternships, setSiteInternships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState({ type: "", text: "" });

  // Launchpad modal state
  const [showLaunchpadModal, setShowLaunchpadModal] = useState(false);
  const [editingLaunchpadId, setEditingLaunchpadId] = useState(null);
  const [launchpadForm, setLaunchpadForm] = useState(EMPTY_LAUNCHPAD_FORM);
  const [savingLaunchpad, setSavingLaunchpad] = useState(false);

  // Site internship modal state
  const [showInternshipModal, setShowInternshipModal] = useState(false);
  const [internshipForm, setInternshipForm] = useState(EMPTY_INTERNSHIP_FORM);
  const [savingInternship, setSavingInternship] = useState(false);

  const isAllowed = authResolved && user?.role === "ambassador";

  const showMessage = (type, text) => {
    setToast({ type, text });
    setTimeout(() => setToast({ type: "", text: "" }), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [lpData, intData] = await Promise.all([
        launchpadService.list({ limit: 100 }),
        internshipService.list({ limit: 50 }),
      ]);
      setLaunchpadItems((Array.isArray(lpData) ? lpData : lpData?.data || []).filter(item => item.createdBy === user?._id));
      const ints = Array.isArray(intData) ? intData : intData?.data || [];
      setSiteInternships(ints);
    } catch (err) {
      showMessage("error", err?.message || "Failed to load opportunities.");
    } finally {
      setLoading(false);
    }
  }, [user?._id]);

  useEffect(() => {
    if (authResolved && isAllowed) {
      loadData();
    } else if (authResolved) {
      setLoading(false);
    }
  }, [authResolved, isAllowed, loadData]);

  const openCreateLaunchpad = () => {
    setEditingLaunchpadId(null);
    setLaunchpadForm(EMPTY_LAUNCHPAD_FORM);
    setShowLaunchpadModal(true);
  };

  const openEditLaunchpad = (item) => {
    setEditingLaunchpadId(item._id);
    setLaunchpadForm({
      position: item.position || "",
      company: item.company || "",
      oneLiner: item.oneLiner || "",
      location: item.location || "",
      stipend: item.stipend || "",
      duration: item.duration || "",
      disciplines: Array.isArray(item.disciplines) ? item.disciplines : [],
      workMode: item.workMode || "Remote",
      stipendType: item.stipendType || "Paid",
      batchYear: item.batchYear || "",
      applyUrl: item.applyUrl || "",
      skills: Array.isArray(item.skills) ? item.skills.join(", ") : "",
      about: item.about || "",
      perks: item.perks || "",
      logoType: item.logoType || "generic",
      featured: Boolean(item.featured),
      isVerified: item.isVerified !== false,
    });
    setShowLaunchpadModal(true);
  };

  const handleSaveLaunchpad = async (e) => {
    e.preventDefault();
    setSavingLaunchpad(true);
    try {
      const skillsArray = launchpadForm.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        ...launchpadForm,
        skills: skillsArray,
        allSkills: skillsArray,
      };
      if (editingLaunchpadId) {
        await launchpadService.update(editingLaunchpadId, payload);
        showMessage("success", "External internship updated on Launchpad.");
      } else {
        await launchpadService.create(payload);
        showMessage("success", "External internship added to Launchpad.");
      }
      setShowLaunchpadModal(false);
      await loadData();
    } catch (err) {
      showMessage("error", err?.message || "Failed to save Launchpad item.");
    } finally {
      setSavingLaunchpad(false);
    }
  };

  const handleDeleteLaunchpad = async (id) => {
    if (!(await dialog.confirm({ title: "Remove Opportunity", message: "Remove this opportunity from Launchpad?", confirmLabel: "Remove", tone: "danger" }))) return;
    try {
      await launchpadService.remove(id);
      showMessage("success", "Launchpad opportunity removed.");
      await loadData();
    } catch (err) {
      showMessage("error", err?.message || "Failed to remove Launchpad item.");
    }
  };

  const handleCreateSiteInternship = async (e) => {
    e.preventDefault();
    setSavingInternship(true);
    try {
      const skillsArray = internshipForm.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await internshipService.create({
        role: internshipForm.title.trim(),
        company: internshipForm.company.trim() || user?.ambassadorCompanyName || "Partner Company",
        location: internshipForm.location.trim() || "Remote",
        mode: internshipForm.mode,
        duration: internshipForm.duration.trim(),
        compensationType: Number(internshipForm.stipend) > 0 ? "paid" : "unpaid",
        stipendMode: "fixed",
        stipendMin: Number(internshipForm.stipend) || 0,
        stipendMax: Number(internshipForm.stipend) || 0,
        skills: skillsArray,
        description: internshipForm.description.trim(),
        ...(internshipForm.applicationDeadline
          ? { applicationDeadline: internshipForm.applicationDeadline }
          : {}),
      });
      showMessage("success", "Site internship created successfully.");
      setShowInternshipModal(false);
      setInternshipForm(EMPTY_INTERNSHIP_FORM);
      await loadData();
    } catch (err) {
      showMessage("error", err?.message || "Failed to create site internship.");
    } finally {
      setSavingInternship(false);
    }
  };

  const filteredLaunchpad = launchpadItems.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      item.position?.toLowerCase().includes(q) ||
      item.company?.toLowerCase().includes(q) ||
      item.location?.toLowerCase().includes(q)
    );
  });

  const filteredSiteInternships = siteInternships.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      item.role?.toLowerCase().includes(q) ||
      item.company?.toLowerCase().includes(q) ||
      item.location?.toLowerCase().includes(q)
    );
  });

  if (!authResolved) return null;
  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-[#F4F7F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-gray-100 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">
            Campus Ambassador Access Required
          </h1>
          <p className="text-sm text-gray-600">
            Only admin-verified Campus Ambassadors can manage Launchpad and site internships here.
          </p>
          <div className="flex flex-wrap gap-3 justify-center pt-2">
            <Link
              href="/signup?role=ambassador"
              className="px-4 py-2 rounded-xl bg-[#009689] text-white text-sm font-semibold hover:bg-[#007e73]"
            >
              Request Ambassador Access
            </Link>
            <Link
              href="/login?role=ambassador"
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 text-sm font-semibold hover:bg-gray-50"
            >
              Ambassador Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7F6] flex">
      <DashboardSidebar
        role="ambassador"
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <DashboardHeader
          title="Campus Ambassador Launchpad"
          subtitle="Add, update, and manage external Launchpad programs and site internships"
          onMenuClick={() => setSidebarOpen(true)}
          role="ambassador"
          user={user}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {toast.text && (
            <div
              className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-sm font-medium ${
                toast.type === "error"
                  ? "bg-red-50 border-red-200 text-red-700"
                  : "bg-emerald-50 border-emerald-200 text-emerald-700"
              }`}
            >
              {toast.type === "error" ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {/* Top Controls */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setActiveTab("external")}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "external"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Rocket className="w-4 h-4 text-[#4B9C93]" />
                External Launchpad ({launchpadItems.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("site")}
                className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "site"
                    ? "bg-white text-gray-900 shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Briefcase className="w-4 h-4 text-[#4B9C93]" />
                Site Internships ({siteInternships.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button onClick={() => switchPortal("student").catch(e => showMessage("error",e.message))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Switch to Student View
              </button>

              {activeTab === "external" ? (
                <button
                  type="button"
                  onClick={openCreateLaunchpad}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#009689] text-white text-xs sm:text-sm font-bold hover:bg-[#007e73] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add External Internship
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowInternshipModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#009689] text-white text-xs sm:text-sm font-bold hover:bg-[#007e73] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Site Internship
                </button>
              )}
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, company, or location..."
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white border border-gray-200 text-sm text-gray-800 focus:outline-none focus:border-[#4B9C93]"
            />
          </div>

          {/* Content List */}
          {loading ? (
            <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500 border border-gray-100">
              Loading opportunities...
            </div>
          ) : activeTab === "external" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredLaunchpad.map((item) => (
                <div
                  key={item._id}
                  className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-[#4B9C93] uppercase tracking-wide">
                          {item.company}
                        </span>
                        <h3 className="text-base font-bold text-gray-900 mt-0.5">
                          {item.position}
                        </h3>
                      </div>
                      {item.featured && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          Featured
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600 mt-2 line-clamp-2">{item.oneLiner}</p>
                    <div className="flex flex-wrap gap-2 mt-3 text-[11px] text-gray-500">
                      {item.location && <span>{item.location}</span>}
                      {item.stipend && <span>• {item.stipend}</span>}
                      {item.batchYear && <span>• Batch {item.batchYear}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-gray-100">
                    <a
                      href={item.applyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#009689] hover:underline"
                    >
                      Apply Link <ExternalLink className="w-3 h-3" />
                    </a>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditLaunchpad(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLaunchpad(item._id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {filteredLaunchpad.length === 0 && (
                <div className="col-span-full bg-white rounded-2xl p-10 text-center text-sm text-gray-500 border border-gray-100">
                  No external Launchpad opportunities found.
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSiteInternships.map((item) => (
                <div
                  key={item._id}
                  className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-[#4B9C93]">{item.company}</span>
                      <h3 className="text-base font-bold text-gray-900">{item.role}</h3>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 capitalize">
                      {item.status || "active"}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 line-clamp-2">{item.description}</p>
                  <div className="flex flex-wrap gap-2 text-[11px] text-gray-500 pt-1">
                    <span>{item.location}</span>
                    <span>• {item.mode}</span>
                    <span>• {item.duration}</span>
                  </div>
                </div>
              ))}
              {filteredSiteInternships.length === 0 && (
                <div className="col-span-full bg-white rounded-2xl p-10 text-center text-sm text-gray-500 border border-gray-100">
                  No site internships found.
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit External Launchpad Modal */}
      {showLaunchpadModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">
                {editingLaunchpadId ? "Update Launchpad Opportunity" : "Add External Internship"}
              </h2>
              <button
                type="button"
                onClick={() => setShowLaunchpadModal(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLaunchpad} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Position *</label>
                  <input
                    required
                    value={launchpadForm.position}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, position: e.target.value })}
                    placeholder="Software Engineering Intern"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Company *</label>
                  <input
                    required
                    value={launchpadForm.company}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, company: e.target.value })}
                    placeholder="Google"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">One-liner Summary *</label>
                <input
                  required
                  value={launchpadForm.oneLiner}
                  onChange={(e) => setLaunchpadForm({ ...launchpadForm, oneLiner: e.target.value })}
                  placeholder="Build scalable cloud systems with engineering mentors."
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Stipend *</label>
                  <input
                    required
                    value={launchpadForm.stipend}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, stipend: e.target.value })}
                    placeholder="₹50,000 / mo"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Location</label>
                  <input
                    value={launchpadForm.location}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, location: e.target.value })}
                    placeholder="Remote / Bengaluru"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Batch Year</label>
                  <input
                    value={launchpadForm.batchYear}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, batchYear: e.target.value })}
                    placeholder="2026, 2027"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Work Mode</label>
                  <select
                    value={launchpadForm.workMode}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, workMode: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {LAUNCHPAD_WORK_MODES.map((mode) => (
                      <option key={mode} value={mode}>{mode}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Stipend Type</label>
                  <select
                    value={launchpadForm.stipendType}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, stipendType: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    {LAUNCHPAD_STIPEND_TYPES.map((type) => (
                      <option key={type} value={type}>{type}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Duration</label>
                  <select
                    value={launchpadForm.duration}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, duration: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    <option value="">Select duration</option>
                    {LAUNCHPAD_DURATIONS.map((dur) => (
                      <option key={dur} value={dur}>{dur}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Engineering Disciplines (tick all that apply)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-gray-200 p-3 bg-slate-50">
                  {LAUNCHPAD_DISCIPLINES.map((discipline) => {
                    const checked = launchpadForm.disciplines.includes(discipline);
                    return (
                      <label
                        key={discipline}
                        className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setLaunchpadForm((prev) => ({
                              ...prev,
                              disciplines: checked
                                ? prev.disciplines.filter((d) => d !== discipline)
                                : [...prev.disciplines, discipline],
                            }));
                          }}
                          className="w-4 h-4 rounded accent-[#4B9C93] cursor-pointer"
                        />
                        <span>{discipline}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">External Apply URL *</label>
                <input
                  required
                  type="url"
                  value={launchpadForm.applyUrl}
                  onChange={(e) => setLaunchpadForm({ ...launchpadForm, applyUrl: e.target.value })}
                  placeholder="https://careers.company.com/apply"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Skills (comma separated)</label>
                <input
                  value={launchpadForm.skills}
                  onChange={(e) => setLaunchpadForm({ ...launchpadForm, skills: e.target.value })}
                  placeholder="React, Node.js, TypeScript"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">About / Description</label>
                <textarea
                  rows={3}
                  value={launchpadForm.about}
                  onChange={(e) => setLaunchpadForm({ ...launchpadForm, about: e.target.value })}
                  className="w-full p-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={launchpadForm.featured}
                    onChange={(e) => setLaunchpadForm({ ...launchpadForm, featured: e.target.checked })}
                  />
                  Featured on Launchpad
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLaunchpadModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLaunchpad}
                  className="px-5 py-2 rounded-xl bg-[#009689] text-white text-xs font-bold hover:bg-[#007e73] cursor-pointer disabled:opacity-50"
                >
                  {savingLaunchpad ? "Saving..." : editingLaunchpadId ? "Save Changes" : "Add Opportunity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Site Internship Modal */}
      {showInternshipModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Add Site Internship</h2>
              <button
                type="button"
                onClick={() => setShowInternshipModal(false)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSiteInternship} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Role Title *</label>
                  <input
                    required
                    value={internshipForm.title}
                    onChange={(e) => setInternshipForm({ ...internshipForm, title: e.target.value })}
                    placeholder="Frontend Developer Intern"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Company *</label>
                  <input
                    required
                    value={internshipForm.company}
                    onChange={(e) => setInternshipForm({ ...internshipForm, company: e.target.value })}
                    placeholder="XyphX"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Location *</label>
                  <input
                    required
                    value={internshipForm.location}
                    onChange={(e) => setInternshipForm({ ...internshipForm, location: e.target.value })}
                    placeholder="Remote"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Mode</label>
                  <select
                    value={internshipForm.mode}
                    onChange={(e) => setInternshipForm({ ...internshipForm, mode: e.target.value })}
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm bg-white"
                  >
                    <option value="Remote">Remote</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Onsite">Onsite</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Duration *</label>
                  <input
                    required
                    value={internshipForm.duration}
                    onChange={(e) => setInternshipForm({ ...internshipForm, duration: e.target.value })}
                    placeholder="3 months"
                    className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Skills (comma separated)</label>
                <input
                  value={internshipForm.skills}
                  onChange={(e) => setInternshipForm({ ...internshipForm, skills: e.target.value })}
                  placeholder="React, JavaScript, Tailwind"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description *</label>
                <textarea
                  required
                  rows={3}
                  value={internshipForm.description}
                  onChange={(e) => setInternshipForm({ ...internshipForm, description: e.target.value })}
                  className="w-full p-3 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInternshipModal(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingInternship}
                  className="px-5 py-2 rounded-xl bg-[#009689] text-white text-xs font-bold hover:bg-[#007e73] cursor-pointer disabled:opacity-50"
                >
                  {savingInternship ? "Publishing..." : "Publish Internship"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
