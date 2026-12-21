"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  LifeBuoy,
  MessageSquare,
  Search,
  RefreshCw,
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  Clock,
  User,
  Send,
  Calendar,
  Tag,
  Check,
  ChevronRight,
  Eye,
  History,
  Shield,
  X,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { adminService } from "@/services/apiClient";

const STATUS_CONFIGS = {
  new: { label: "New", color: "bg-amber-50 text-amber-800 border-amber-200" },
  viewed: { label: "Viewed", color: "bg-sky-50 text-sky-800 border-sky-200" },
  in_progress: { label: "In Progress", color: "bg-blue-50 text-blue-800 border-blue-200" },
  waiting_user: { label: "Waiting for User", color: "bg-purple-50 text-purple-800 border-purple-200" },
  resolved: { label: "Resolved", color: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  reopened: { label: "Reopened", color: "bg-rose-50 text-rose-800 border-rose-200" },
  open: { label: "Open", color: "bg-amber-50 text-amber-800 border-amber-200" },
  closed: { label: "Closed", color: "bg-gray-100 text-gray-700 border-gray-200" },
};

export default function AdminTicketsPage() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [activeTicket, setActiveTicket] = useState(null);
  const [activeTicketLoading, setActiveTicketLoading] = useState(false);

  // Reply state
  const [replyText, setReplyText] = useState("");
  const [replyStatus, setReplyStatus] = useState("waiting_user");
  const [sendingReply, setSendingReply] = useState(false);

  // Status update state
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Toast
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (message, type = "success") => {
    setToastMessage({ message, type });
    setTimeout(() => {
      setToastMessage((cur) => (cur?.message === message ? null : cur));
    }, 4500);
  };

  // Load ticket list
  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminService.getTickets({
        status: statusFilter !== "all" ? statusFilter : undefined,
      });
      if (Array.isArray(res)) {
        setTickets(res);
        if (!selectedTicketId && res.length > 0) {
          setSelectedTicketId(res[0]._id || res[0].id);
        }
      } else {
        setTickets([]);
      }
    } catch (err) {
      setTickets([]);
      showToast(err?.message || "Failed to load support tickets", "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, selectedTicketId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  // Load selected ticket details
  const loadTicketDetails = useCallback(async (ticketId) => {
    if (!ticketId) return;
    setActiveTicketLoading(true);
    try {
      const ticket = await adminService.getTicketById(ticketId);
      if (ticket) {
        setActiveTicket(ticket);
        // If ticket was new, it transitioned to viewed on the server
        if (ticket.status === "viewed") {
          setTickets((prev) =>
            prev.map((t) =>
              (t._id || t.id) === ticketId ? { ...t, status: "viewed" } : t
            )
          );
        }
      }
    } catch (err) {
      showToast(err?.message || "Failed to load ticket details", "error");
    } finally {
      setActiveTicketLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTicketId) {
      loadTicketDetails(selectedTicketId);
    }
  }, [selectedTicketId, loadTicketDetails]);

  // Action: Send Reply
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || !activeTicket) return;

    setSendingReply(true);
    const ticketId = activeTicket._id || activeTicket.id;
    try {
      const res = await adminService.replyTicket(ticketId, replyText.trim(), replyStatus);
      showToast(
        "Reply sent successfully. A notification has been dispatched to the user.",
        "success"
      );
      setReplyText("");
      // Update active ticket
      if (res?.data) {
        setActiveTicket(res.data);
      } else {
        await loadTicketDetails(ticketId);
      }
      // Update in ticket list
      setTickets((prev) =>
        prev.map((t) =>
          (t._id || t.id) === ticketId
            ? { ...t, status: replyStatus, response: replyText.trim() }
            : t
        )
      );
    } catch (err) {
      showToast(err?.message || "Failed to send reply to user", "error");
    } finally {
      setSendingReply(false);
    }
  };

  // Action: Change Status Explicitly
  const handleStatusChange = async (nextStatus) => {
    if (!activeTicket || updatingStatus) return;
    setUpdatingStatus(true);
    const ticketId = activeTicket._id || activeTicket.id;
    try {
      const res = await adminService.updateTicketStatus(
        ticketId,
        nextStatus,
        `Admin transitioned status to ${nextStatus.replace("_", " ")}`
      );
      showToast(`Status updated to ${nextStatus.replace("_", " ")}.`, "success");
      if (res?.data) {
        setActiveTicket(res.data);
      } else {
        await loadTicketDetails(ticketId);
      }
      setTickets((prev) =>
        prev.map((t) =>
          (t._id || t.id) === ticketId ? { ...t, status: nextStatus } : t
        )
      );
    } catch (err) {
      showToast(err?.message || "Failed to update ticket status", "error");
    } finally {
      setUpdatingStatus(false);
    }
  };

  // Filtered tickets
  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter === "open" && ["resolved", "closed"].includes(t.status)) {
        return false;
      }
      if (
        statusFilter !== "all" &&
        statusFilter !== "open" &&
        t.status !== statusFilter
      ) {
        return false;
      }

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (t.name || "").toLowerCase().includes(q) ||
        (t.email || "").toLowerCase().includes(q) ||
        (t.subject || "").toLowerCase().includes(q) ||
        (t.category || "").toLowerCase().includes(q) ||
        (t.message || "").toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const activeCount = tickets.filter(
    (t) => !["resolved", "closed"].includes(t.status)
  ).length;

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative">
        <DashboardHeader />

        <main className="flex-1 p-6 sm:p-8 max-w-7xl mx-auto w-full">
          {/* Toast Notification */}
          {toastMessage && (
            <div
              className={`mb-6 p-4 rounded-2xl border text-sm font-semibold flex items-center justify-between shadow-xs transition-all ${
                toastMessage.type === "error"
                  ? "bg-red-50 border-red-200 text-red-900"
                  : toastMessage.type === "info"
                  ? "bg-sky-50 border-sky-200 text-sky-900"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <span className="flex items-center gap-2">
                {toastMessage.type === "error" ? (
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                ) : (
                  <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                )}
                <span>{toastMessage.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-xs font-bold hover:underline cursor-pointer ml-4"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Breadcrumb */}
          <div className="mb-4">
            <Link
              href="/admin/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Overview</span>
            </Link>
          </div>

          {/* Heading */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <LifeBuoy className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-black text-gray-900 tracking-tight">
                    Tickets Management
                  </h1>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Helpdesk support inquiries, account assistance, replies, and status resolution workflows.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto">
              <span className="px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-200">
                {activeCount} Active Ticket{activeCount === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                onClick={loadTickets}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#4B9C93]" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Status Tabs & Search Filter Bar */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden mb-6">
            <div className="p-4 sm:p-6 bg-[#F8FAFC] border-b border-gray-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: "all", label: "All" },
                  { key: "new", label: "New" },
                  { key: "viewed", label: "Viewed" },
                  { key: "in_progress", label: "In Progress" },
                  { key: "waiting_user", label: "Waiting for User" },
                  { key: "resolved", label: "Resolved" },
                  { key: "reopened", label: "Reopened" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      statusFilter === tab.key
                        ? "bg-[#181E29] text-white shadow-2xs"
                        : "bg-white border border-gray-200 text-gray-600 hover:bg-slate-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tickets by subject, requester..."
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#4B9C93]"
                />
              </div>
            </div>

            {/* Split View Layout: Ticket List & Ticket Details */}
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[580px]">
              {/* Left Column: Ticket List (5 cols) */}
              <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-gray-100 overflow-y-auto max-h-[300px] lg:max-h-[750px]">
                {loading ? (
                  <div className="p-8 text-center text-xs text-gray-400">Loading tickets...</div>
                ) : filteredTickets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    No tickets match the selected filter.
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {filteredTickets.map((t) => {
                      const tId = t._id || t.id;
                      const isSelected = selectedTicketId === tId;
                      const cfg = STATUS_CONFIGS[t.status] || STATUS_CONFIGS.open;
                      const formattedDate = t.createdAt
                        ? new Date(t.createdAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })
                        : "—";

                      return (
                        <div
                          key={tId}
                          onClick={() => setSelectedTicketId(tId)}
                          className={`p-4 transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-slate-50 border-l-4 border-[#009689]"
                              : "hover:bg-slate-50/60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                              {t.category || "General"}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${cfg.color}`}
                            >
                              {cfg.label}
                            </span>
                          </div>

                          <div className="font-bold text-gray-900 text-sm line-clamp-1">
                            {t.subject}
                          </div>

                          <div className="text-xs text-gray-500 line-clamp-2 mt-1">
                            {t.message}
                          </div>

                          <div className="flex items-center justify-between mt-3 text-[11px] text-gray-400">
                            <span className="font-semibold text-gray-700">{t.name}</span>
                            <span>{formattedDate}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Column: Ticket Inspection & Reply Thread (7 cols) */}
              <div className="lg:col-span-7 p-6 flex flex-col justify-between overflow-y-auto max-h-[750px]">
                {activeTicketLoading ? (
                  <div className="p-12 text-center text-xs text-gray-400">
                    Loading ticket conversation details...
                  </div>
                ) : !activeTicket ? (
                  <div className="p-12 text-center text-xs text-gray-400">
                    Select a ticket from the left panel to inspect its full conversation.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Header Details */}
                    <div className="border-b border-gray-100 pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full">
                          {activeTicket.category || "General Inquiry"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gray-500 font-semibold mr-1">Status:</span>
                          <span
                            className={`text-xs font-bold px-3 py-1 rounded-full border capitalize ${
                              STATUS_CONFIGS[activeTicket.status]?.color ||
                              STATUS_CONFIGS.open.color
                            }`}
                          >
                            {STATUS_CONFIGS[activeTicket.status]?.label || activeTicket.status}
                          </span>
                        </div>
                      </div>

                      <h2 className="text-xl font-bold text-gray-900">{activeTicket.subject}</h2>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 mt-2 font-medium">
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-gray-400" />
                          <strong className="text-gray-900">{activeTicket.name}</strong>
                          <span className="font-mono text-gray-400">({activeTicket.email})</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-gray-400" />
                          {activeTicket.createdAt
                            ? new Date(activeTicket.createdAt).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "—"}
                        </span>
                      </div>
                    </div>

                    {/* Quick Status Transition Controls */}
                    <div className="bg-gray-50/80 p-3 rounded-2xl border border-gray-100 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mr-1">
                        Transition Status:
                      </span>
                      {[
                        { key: "in_progress", label: "In Progress" },
                        { key: "waiting_user", label: "Waiting for User" },
                        { key: "resolved", label: "Resolve" },
                        { key: "reopened", label: "Reopen" },
                      ].map((btn) => (
                        <button
                          key={btn.key}
                          type="button"
                          disabled={activeTicket.status === btn.key || updatingStatus}
                          onClick={() => handleStatusChange(btn.key)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-gray-200 text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    {/* Conversation & Replies Thread */}
                    <div className="space-y-4">
                      {/* Original User Message */}
                      <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-2xs">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-bold text-gray-900">
                            {activeTicket.name} <span className="text-gray-400 font-normal">(Requester)</span>
                          </span>
                          <span className="text-[10px] text-gray-400">Original Inquiry</span>
                        </div>
                        <p className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                          {activeTicket.message}
                        </p>
                      </div>

                      {/* Thread Replies */}
                      {Array.isArray(activeTicket.replies) &&
                        activeTicket.replies.map((reply, idx) => (
                          <div
                            key={reply._id || idx}
                            className={`rounded-2xl p-4 border ${
                              reply.senderRole === "admin"
                                ? "bg-[#E6F7F3]/40 border-[#4B9C93]/30 ml-4"
                                : "bg-white border-gray-200 mr-4"
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-xs font-bold text-[#0D9488] flex items-center gap-1.5">
                                <Shield className="w-3 h-3 text-[#0D9488]" />
                                {reply.senderName || "Support Team"}
                                <span className="text-[10px] font-normal text-gray-400">
                                  (Admin Reply)
                                </span>
                              </span>
                              <span className="text-[10px] text-gray-400">
                                {reply.createdAt
                                  ? new Date(reply.createdAt).toLocaleTimeString("en-US", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })
                                  : "Just now"}
                              </span>
                            </div>
                            <p className="text-xs text-gray-800 leading-relaxed whitespace-pre-wrap">
                              {reply.message}
                            </p>
                          </div>
                        ))}
                    </div>

                    {/* Status History Timeline */}
                    {Array.isArray(activeTicket.statusHistory) &&
                      activeTicket.statusHistory.length > 0 && (
                        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                          <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5 text-gray-400" />
                            <span>Audit & Status History</span>
                          </div>
                          <div className="space-y-1.5">
                            {activeTicket.statusHistory.map((h, i) => (
                              <div
                                key={h._id || i}
                                className="text-[11px] text-gray-600 flex items-center justify-between"
                              >
                                <span>
                                  <strong className="text-gray-800 capitalize">
                                    {(h.status || "").replace("_", " ")}
                                  </strong>{" "}
                                  by {h.changedBy} {h.notes ? `(${h.notes})` : ""}
                                </span>
                                <span className="text-gray-400">
                                  {h.changedAt ? new Date(h.changedAt).toLocaleTimeString() : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* Reply Composer Box */}
                    <form onSubmit={handleSendReply} className="border-t border-gray-100 pt-4">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                          Reply to Requester
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500">Post-reply status:</span>
                          <select
                            value={replyStatus}
                            onChange={(e) => setReplyStatus(e.target.value)}
                            className="text-xs font-semibold bg-white border border-gray-200 rounded-lg px-2 py-1 text-gray-700 focus:outline-none focus:border-[#4B9C93]"
                          >
                            <option value="waiting_user">Waiting for User</option>
                            <option value="in_progress">In Progress</option>
                            <option value="resolved">Resolved</option>
                          </select>
                        </div>
                      </div>

                      <textarea
                        rows={4}
                        required
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Write your response to ${activeTicket.name}... This reply will appear in their notification center.`}
                        className="w-full p-3 rounded-2xl border border-gray-200 text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#4B9C93] shadow-2xs"
                      />

                      <div className="flex items-center justify-between mt-2">
                        <span className="text-[11px] text-gray-400">
                          Notification will be delivered directly to{" "}
                          <strong className="text-gray-600">{activeTicket.email}</strong>.
                        </span>
                        <button
                          type="submit"
                          disabled={sendingReply || !replyText.trim()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#009689] text-white hover:bg-[#007e73] disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sendingReply ? "Sending Reply..." : "Send Reply & Notify"}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
