"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle2,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  ExternalLink,
  Sparkles,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Info,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { planService, DEFAULT_PLANS } from "@/services/apiClient";
import { useAuth, getUserRole } from "@/hooks/useAuth";

export default function AdminPlansPage() {
  const { user, authResolved } = useAuth();
  const [activeAudience, setActiveAudience] = useState("student"); // "student" | "company"
  const [selectedPlanKey, setSelectedPlanKey] = useState("free"); // "free" | "plus" | "pro"
  const [plans, setPlans] = useState([]);
  const [formData, setFormData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const role = getUserRole(user);

  // Fetch all plans on mount
  const loadPlans = async () => {
    setIsLoading(true);
    setServerError("");
    try {
      const data = await planService.getAllAdminPlans();
      if (Array.isArray(data) && data.length > 0) {
        setPlans(data);
      } else {
        const fallbacks = [...DEFAULT_PLANS.student, ...DEFAULT_PLANS.company];
        setPlans(fallbacks);
      }
    } catch (err) {
      setServerError(err.message || "Failed to load plans from server. Showing local fallbacks.");
      setPlans([...DEFAULT_PLANS.student, ...DEFAULT_PLANS.company]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  // Sync formData whenever plans, activeAudience, or selectedPlanKey change (when not dirty)
  useEffect(() => {
    if (plans.length === 0) return;
    if (isDirty) return;
    const target = plans.find(
      (p) => p.role === activeAudience && (p.planKey || "").toLowerCase() === selectedPlanKey
    );
    if (target) {
      setFormData(JSON.parse(JSON.stringify(target)));
      setIsDirty(false);
      setValidationErrors({});
    }
  }, [plans, activeAudience, selectedPlanKey, isDirty]);

  // Warn on browser tab close / refresh if there are unsaved edits
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "You have unsaved plan edits. Are you sure you want to leave?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Tab switch handler with unsaved changes prompt
  const handleAudienceChange = (newAudience) => {
    if (newAudience === activeAudience) return;
    if (isDirty) {
      const confirmLeave = window.confirm(
        "You have unsaved changes on the current plan. Are you sure you want to switch audience without saving?"
      );
      if (!confirmLeave) return;
    }
    setActiveAudience(newAudience);
    setIsDirty(false);
    setValidationErrors({});
    setServerError("");
  };

  // Plan switch handler with unsaved changes prompt
  const handlePlanSelect = (newPlanKey) => {
    if (newPlanKey === selectedPlanKey) return;
    if (isDirty) {
      const confirmLeave = window.confirm(
        "You have unsaved changes on the current plan. Are you sure you want to switch plan without saving?"
      );
      if (!confirmLeave) return;
    }
    setSelectedPlanKey(newPlanKey);
    setIsDirty(false);
    setValidationErrors({});
    setServerError("");
  };

  // Form field modification handler
  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
    setIsDirty(true);
    // Clear field-specific validation error on edit
    if (validationErrors[field]) {
      setValidationErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  };

  // Handler for popular tier toggle enforcing at most one popular tier per audience
  const handlePopularToggle = (checked) => {
    handleFieldChange("isPopular", checked);
    setPlans((prevPlans) =>
      prevPlans.map((p) => {
        if (p.role === activeAudience) {
          const isTarget =
            (p._id && p._id === formData?._id) ||
            (p.planKey || "").toLowerCase() === selectedPlanKey;
          if (isTarget) {
            return { ...p, isPopular: checked };
          }
          if (checked) {
            // Automatically clear popular flag on all other plans within this audience
            return { ...p, isPopular: false };
          }
        }
        return p;
      })
    );
  };

  // Quick helper to configure as a Free plan without misleading pricing
  const handleSetFreeDefaults = () => {
    setFormData((prev) => ({
      ...prev,
      price: "0",
      billingPeriod: "Forever",
    }));
    setIsDirty(true);
    setValidationErrors((prev) => {
      const copy = { ...prev };
      delete copy.price;
      return copy;
    });
  };

  // Feature row modification handlers
  const handleFeatureTextChange = (idx, text) => {
    setFormData((prev) => {
      const copyFeatures = [...(prev.features || [])];
      copyFeatures[idx] = { ...copyFeatures[idx], text };
      return { ...prev, features: copyFeatures };
    });
    setIsDirty(true);
  };

  const handleFeatureToggle = (idx) => {
    setFormData((prev) => {
      const copyFeatures = [...(prev.features || [])];
      copyFeatures[idx] = {
        ...copyFeatures[idx],
        included: !copyFeatures[idx].included,
      };
      return { ...prev, features: copyFeatures };
    });
    setIsDirty(true);
  };

  const handleAddFeature = () => {
    setFormData((prev) => ({
      ...prev,
      features: [
        ...(prev.features || []),
        { text: "New plan feature", included: true, placeholder: false },
      ],
    }));
    setIsDirty(true);
  };

  const handleRemoveFeature = (idx) => {
    setFormData((prev) => ({
      ...prev,
      features: (prev.features || []).filter((_, i) => i !== idx),
    }));
    setIsDirty(true);
  };

  // Client-side validation
  const validateForm = () => {
    const errors = {};

    if (!formData.name || !formData.name.trim()) {
      errors.name = "Plan name is required.";
    }

    const rawPrice = String(formData.price || "").replace(/^[₹$\s]+/, "").trim();
    if (rawPrice === "") {
      errors.price = "Price is required (enter 0 for Free or ___ for placeholder).";
    } else if (rawPrice !== "___" && rawPrice.toLowerCase() !== "free") {
      const num = Number(rawPrice);
      if (isNaN(num)) {
        errors.price = "Price must be a valid number (e.g. 0, 499) or placeholder (___).";
      } else if (num < 0) {
        errors.price = "Price cannot be negative.";
      }
    }

    if (!formData.features || formData.features.length === 0) {
      errors.features = "Plan must have at least one feature item.";
    } else {
      const emptyIdx = formData.features.findIndex((f) => !f.text || !f.text.trim());
      if (emptyIdx !== -1) {
        errors.features = `Feature row ${emptyIdx + 1} cannot have empty text.`;
      }
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Save handler
  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setServerError("");
    setSuccessMessage("");

    if (!validateForm()) {
      return;
    }

    setIsSaving(true);
    const planIdentifier = formData._id || `${activeAudience}-${selectedPlanKey}`;

    try {
      const payload = {
        ...formData,
        role: activeAudience,
        planKey: selectedPlanKey,
      };

      await planService.updatePlan(planIdentifier, payload);

      // Update local plans cache and persist audience exclusivity
      setPlans((prev) =>
        prev.map((p) => {
          if (p.role === activeAudience) {
            const isTarget =
              (p._id && p._id === formData._id) ||
              (p.planKey || "").toLowerCase() === selectedPlanKey;
            if (isTarget) {
              return { ...p, ...payload };
            }
            if (payload.isPopular) {
              return { ...p, isPopular: false };
            }
          }
          return p;
        })
      );

      setIsDirty(false);
      setSuccessMessage(
        `${activeAudience === "company" ? "Company" : "Student"} ${formData.name} plan updated successfully!`
      );
      setTimeout(() => setSuccessMessage(""), 4500);
    } catch (err) {
      setServerError(err.message || "Failed to save plan. Please verify the API connection.");
    } finally {
      setIsSaving(false);
    }
  };

  // Reset all plans to defaults handler
  const handleResetDefaults = async () => {
    if (!window.confirm("Are you sure you want to reset all Student and Company plans to system defaults?")) {
      return;
    }
    setIsLoading(true);
    setServerError("");
    try {
      await planService.resetPlans();
      await loadPlans();
      setIsDirty(false);
      setSuccessMessage("All plans have been reset to system default configurations.");
      setTimeout(() => setSuccessMessage(""), 4500);
    } catch (err) {
      setServerError("Failed to reset plans: " + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Check admin authorization
  if (authResolved && role && role !== "admin") {
    return (
      <div className="min-h-screen bg-[#F7F9F9] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-red-100 shadow-sm text-center">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Access Denied</h2>
          <p className="text-xs sm:text-sm text-gray-500 mb-6">
            Core administrator privileges are required to configure subscription and membership tiers.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4B9C93] text-white text-xs font-bold"
          >
            Return to Safety
          </Link>
        </div>
      </div>
    );
  }

  const isFreePlan = selectedPlanKey === "free" || formData?.price === "0";

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader
          title="Subscription & Plan Manager"
          subtitle=""
        />

        <main className="flex-1 p-4 sm:p-8 max-w-7xl mx-auto w-full">
          {/* ──── Top Audience Selector & Action Bar ──── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            {/* Audience Tabs: Student vs Company */}
            <div className="flex items-center gap-2 p-1 bg-gray-200/60 rounded-2xl w-fit">
              <button
                type="button"
                onClick={() => handleAudienceChange("student")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  activeAudience === "student"
                    ? "bg-white text-[#202631] shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Student Plans
              </button>
              <button
                type="button"
                onClick={() => handleAudienceChange("company")}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  activeAudience === "company"
                    ? "bg-white text-[#202631] shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Company Plans
              </button>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2">
              {activeAudience === "company" && (
                <Link
                  href="/company/plans"
                  target="_blank"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs"
                  title="View live comparison page as seen by users"
                >
                  <span>Live Preview</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              )}

              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
                title="Reset all tiers to system defaults"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            </div>
          </div>

          {/* ──── Notification Banners (Saved, Validation Error, Server Error, Dirty Warning) ──── */}
          {successMessage && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-3 text-xs sm:text-sm font-medium animate-in fade-in duration-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {serverError && (
            <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 flex items-center gap-3 text-xs sm:text-sm font-medium">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          {Object.keys(validationErrors).length > 0 && (
            <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3 text-xs sm:text-sm">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold">Please correct the following before saving:</span>
                <ul className="list-disc list-inside">
                  {Object.values(validationErrors).map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {isDirty && !successMessage && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-teal-50 border border-[#4B9C93]/30 text-[#2D7A70] flex items-center justify-between text-xs font-medium">
              <span className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#4B9C93]" />
                You have unsaved changes in the {formData?.name} plan. Remember to save your updates.
              </span>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="px-3 py-1 rounded-lg bg-[#4B9C93] hover:bg-[#3D867E] text-white font-bold text-[11px] cursor-pointer"
              >
                {isSaving ? "Saving..." : "Save Now"}
              </button>
            </div>
          )}

          {/* ──── Plan Selector Tabs: Free, Plus, Pro ──── */}
          <div className="flex flex-wrap items-center gap-3 mb-6">
            {["free", "plus", "pro"].map((key) => {
              const plan = plans.find(
                (p) => p.role === activeAudience && (p.planKey || "").toLowerCase() === key
              );
              const isSelected = selectedPlanKey === key;
              const title = plan ? plan.name : key.charAt(0).toUpperCase() + key.slice(1);

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handlePlanSelect(key)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#202631] text-white border-[#202631] shadow-xs"
                      : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <span>{title} Plan</span>
                  {plan?.badge && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] ${
                        isSelected
                          ? "bg-white/20 text-white font-semibold"
                          : "bg-gray-100 text-gray-600 font-medium"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ──── Current Editing Header Badge ──── */}
          <div className="flex items-center gap-2.5 mb-6 px-4 py-2.5 bg-white rounded-2xl border border-gray-200 shadow-2xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">
              Currently Editing:
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#202631]">
              <span className="capitalize">{activeAudience} Plans</span>
              <ArrowRight className="w-3.5 h-3.5 text-gray-400" />
              <span className="text-[#3D867E] underline decoration-[#4B9C93]/40 underline-offset-2">
                {formData?.name || selectedPlanKey} Tier
              </span>
            </span>
            {isDirty && (
              <span className="ml-auto text-[10px] font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                Unsaved Edits
              </span>
            )}
          </div>

          {/* ──── Editor & Live Preview Grid ──── */}
          {isLoading || !formData ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-gray-200 shadow-xs">
              <div className="w-8 h-8 border-3 border-[#4B9C93] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-xs text-gray-500 font-medium">Loading plan configuration...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Form Editor (8 cols) */}
              <div className="lg:col-span-8 bg-white rounded-3xl border border-gray-200 shadow-xs p-6 sm:p-8">
                <form onSubmit={handleSave} className="space-y-6">
                  {/* Name & Badge Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                        Plan Display Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={formData.name || ""}
                        onChange={(e) => handleFieldChange("name", e.target.value)}
                        placeholder="e.g. Free, Plus, Pro"
                        className={`w-full px-3.5 py-2 rounded-xl border text-sm font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-[#4B9C93] ${
                          validationErrors.name ? "border-red-300 bg-red-50/30" : "border-gray-200"
                        }`}
                      />
                      {validationErrors.name && (
                        <p className="text-[11px] text-red-600 font-medium mt-1">
                          {validationErrors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                        Badge Label
                      </label>
                      <input
                        type="text"
                        value={formData.badge || ""}
                        onChange={(e) => handleFieldChange("badge", e.target.value)}
                        placeholder="e.g. Starter, Level up, Most popular"
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-[#4B9C93]"
                      />
                    </div>
                  </div>

                  {/* Pricing & Billing Period Section */}
                  <div className="p-4 rounded-2xl bg-gray-50/70 border border-gray-100 space-y-4">
                    {/* Free Plan Quick Toggle Option */}
                    <div className="flex items-center justify-between pb-3 border-b border-gray-200/60">
                      <div className="flex items-center gap-2">
                        <Info className="w-4 h-4 text-[#4B9C93]" />
                        <span className="text-xs font-bold text-gray-800">
                          Free Plan Configuration
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleSetFreeDefaults}
                        className="text-[11px] font-bold text-[#3D867E] hover:underline cursor-pointer"
                      >
                        Set as 100% Free (₹0 Forever)
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                          Price Amount <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-2 text-sm font-bold text-gray-400">
                            ₹
                          </span>
                          <input
                            type="text"
                            value={formData.price || ""}
                            onChange={(e) =>
                              handleFieldChange("price", e.target.value.replace(/^₹/, "").trim())
                            }
                            placeholder="0 or 499 or ___"
                            className={`w-full pl-8 pr-3.5 py-2 rounded-xl border text-sm font-extrabold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-[#4B9C93] ${
                              validationErrors.price ? "border-red-300 bg-red-50/30" : "border-gray-200 bg-white"
                            }`}
                          />
                        </div>
                        {validationErrors.price ? (
                          <p className="text-[11px] text-red-600 font-medium mt-1">
                            {validationErrors.price}
                          </p>
                        ) : (
                          <p className="text-[10px] text-gray-400 mt-1">
                            Use 0 for free tiers, a positive number for paid, or ___ for placeholder.
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                          Billing Period
                        </label>
                        <input
                          type="text"
                          value={formData.billingPeriod || ""}
                          onChange={(e) => handleFieldChange("billingPeriod", e.target.value)}
                          placeholder="Forever, / month, / year, etc."
                          className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-medium text-gray-700 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#4B9C93]"
                        />
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span className="text-[10px] text-gray-400">Presets:</span>
                          <button
                            type="button"
                            onClick={() => handleFieldChange("billingPeriod", "Forever")}
                            className="text-[10px] font-semibold text-[#4B9C93] hover:underline"
                          >
                            Forever
                          </button>
                          <span className="text-gray-300">•</span>
                          <button
                            type="button"
                            onClick={() => handleFieldChange("billingPeriod", "/ month")}
                            className="text-[10px] font-semibold text-[#4B9C93] hover:underline"
                          >
                            / month
                          </button>
                          <span className="text-gray-300">•</span>
                          <button
                            type="button"
                            onClick={() => handleFieldChange("billingPeriod", "/ year")}
                            className="text-[10px] font-semibold text-[#4B9C93] hover:underline"
                          >
                            / year
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                      Short Plan Description
                    </label>
                    <textarea
                      rows={2}
                      value={formData.description || ""}
                      onChange={(e) => handleFieldChange("description", e.target.value)}
                      placeholder="Summary of who this tier is for and what benefits it unlocks..."
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-[#4B9C93]"
                    />
                  </div>

                  {/* Button Label & Popular Highlight */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">
                        Action Button Label
                      </label>
                      <input
                        type="text"
                        value={formData.buttonText || ""}
                        onChange={(e) => handleFieldChange("buttonText", e.target.value)}
                        placeholder="Current plan or Upgrade to..."
                        className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm font-semibold text-gray-800"
                      />
                    </div>

                    <div className="flex items-center gap-2.5 pt-4">
                      <input
                        type="checkbox"
                        id="isPopularToggle"
                        checked={Boolean(formData.isPopular)}
                        onChange={(e) => handlePopularToggle(e.target.checked)}
                        className="w-4 h-4 text-[#4B9C93] rounded-sm focus:ring-[#4B9C93] cursor-pointer"
                      />
                      <label
                        htmlFor="isPopularToggle"
                        className="text-xs font-bold text-gray-800 cursor-pointer"
                      >
                        Highlight as Most Popular Tier
                      </label>
                    </div>
                  </div>

                  {/* Feature Matrix Editor */}
                  <div className="pt-2 border-t border-gray-100">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <label className="text-[11px] font-bold text-gray-500 uppercase tracking-wider block">
                          Features Matrix ({formData.features?.length || 0})
                        </label>
                        <p className="text-[10px] text-gray-400">
                          Toggle the checkmark to include or exclude a feature (renders as checkmark or dash).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddFeature}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#E6F7F3] text-[#2D7A70] hover:bg-[#d5f3ec] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Feature</span>
                      </button>
                    </div>

                    {validationErrors.features && (
                      <p className="text-[11px] text-red-600 font-medium mb-2">
                        {validationErrors.features}
                      </p>
                    )}

                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {formData.features?.map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2 rounded-xl bg-gray-50 border border-gray-200/70"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(f.included)}
                            onChange={() => handleFeatureToggle(idx)}
                            title={f.included ? "Feature is Included (Check)" : "Feature is Not Included (Dash)"}
                            className="w-4 h-4 text-[#4B9C93] rounded-sm focus:ring-[#4B9C93] cursor-pointer"
                          />
                          <input
                            type="text"
                            value={f.text || ""}
                            onChange={(e) => handleFeatureTextChange(idx, e.target.value)}
                            placeholder="Feature description text..."
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-white text-gray-800 focus:outline-hidden focus:ring-1 focus:ring-[#4B9C93]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveFeature(idx)}
                            className="p-1 text-gray-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            title="Remove this feature row"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Save Changes Button */}
                  <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-4">
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl text-xs sm:text-sm font-bold bg-[#4B9C93] hover:bg-[#3D867E] text-white transition-all cursor-pointer shadow-xs disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" />
                      <span>{isSaving ? "Saving Changes..." : `Save ${formData.name} Plan`}</span>
                    </button>

                    {isDirty && (
                      <span className="text-xs text-amber-600 font-medium">
                        Unsaved edits pending
                      </span>
                    )}
                  </div>
                </form>
              </div>

              {/* Right Column: Live Plan Card Preview (4 cols) */}
              <div className="lg:col-span-4 sticky top-6">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                    Live Audience Preview
                  </span>
                  <span className="text-[10px] font-bold text-[#4B9C93] bg-[#E6F7F3] px-2 py-0.5 rounded-full capitalize">
                    {activeAudience} View
                  </span>
                </div>

                <div
                  className={`relative bg-white rounded-3xl p-6 border transition-all overflow-hidden ${
                    formData.isPopular
                      ? "border-gray-200 shadow-md ring-1 ring-black/5"
                      : "border-gray-100 shadow-sm"
                  }`}
                >
                  {/* Subtle top accent for popular tier */}
                  {formData.isPopular && (
                    <div className="absolute top-0 inset-x-0 h-[3px] bg-[#3D867E]" />
                  )}

                  <div>
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h3 className="text-xl font-bold text-gray-900 tracking-tight">
                        {formData.name || "Plan Name"}
                      </h3>
                      {formData.badge && (
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#E6F7F3] text-[#2D7A70]">
                          {formData.badge}
                        </span>
                      )}
                    </div>

                    {/* Price */}
                    <div className="flex items-baseline gap-1.5 mb-2">
                      <span className="text-3xl font-extrabold text-gray-950 tracking-tight">
                        {formData.price
                          ? formData.price.startsWith("₹")
                            ? formData.price
                            : `₹${formData.price}`
                          : "₹___"}
                      </span>
                      {formData.billingPeriod && (
                        <span className="text-xs font-medium text-gray-500">
                          {formData.billingPeriod}
                        </span>
                      )}
                    </div>

                    {/* Description */}
                    <p className="text-xs text-gray-600 leading-relaxed min-h-[38px] mb-4">
                      {formData.description || "No description provided."}
                    </p>

                    {/* Features List */}
                    <div className="space-y-2.5">
                      {formData.features?.map((feature, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 text-xs leading-snug"
                        >
                          {feature.included ? (
                            <CheckCircle2 className="w-4 h-4 text-[#3D867E] shrink-0 mt-0.5" />
                          ) : (
                            <div className="w-4 flex justify-center shrink-0 mt-0.5 text-gray-300 font-bold text-xs">
                              —
                            </div>
                          )}
                          <span
                            className={
                              feature.included
                                ? "text-gray-700 font-medium"
                                : "text-gray-400 font-normal"
                            }
                          >
                            {feature.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Button */}
                  <div className="mt-6 pt-2">
                    <button
                      type="button"
                      disabled
                      className={`w-full py-3 px-4 rounded-xl text-center text-xs font-semibold ${
                        isFreePlan
                          ? "bg-[#F0F4F8] text-gray-600"
                          : formData.isPopular
                          ? "bg-[#0F5A51] text-white"
                          : "bg-[#A3E5D9] text-[#134E48]"
                      }`}
                    >
                      {formData.buttonText || (isFreePlan ? "Current plan" : `Upgrade to ${formData.name}`)}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
