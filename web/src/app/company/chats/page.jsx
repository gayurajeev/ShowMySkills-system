"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Send,
  Search,
  Paperclip,
  CheckCheck,
  GraduationCap,
} from "lucide-react";
import DashboardSidebar from "@/components/DashboardSidebar";
import DashboardHeader from "@/components/DashboardHeader";
import { chatService } from "@/services/apiClient";

export default function CompanyChatsPage() {
  const [convList, setConvList] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [inputText, setInputText] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  const mapConversation = (conversation) => {
    const person = conversation.otherUser || {};
    return {
      id: String(conversation.id || conversation._id),
      receiverId: String(person._id || person.id || ""),
      name: person.name || "Candidate",
      avatar: person.profileIcon || `https://ui-avatars.com/api/?name=${encodeURIComponent(person.name || "Candidate")}&background=4B9C93&color=fff&size=100`,
      college: person.college || "",
      role: person.headline || "Student",
      time: conversation.lastMessageAt ? new Date(conversation.lastMessageAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "",
      lastMessage: conversation.lastMessage || "",
      unread: Number(conversation.unread || 0),
    };
  };

  const loadMessages = async (conversationId) => {
    const result = await chatService.getMessages(conversationId);
    const currentUser = JSON.parse(localStorage.getItem("user") || "{}");
    const currentId = String(currentUser._id || currentUser.id || "");
    setChatMessages((Array.isArray(result) ? result : []).map((message) => ({
      id: String(message._id || message.id),
      sender: String(message.sender?._id || message.sender || "") === currentId ? "company" : "student",
      text: message.text || "",
      time: message.time || (message.createdAt ? new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""),
    })));
    await chatService.markAsRead(conversationId);
  };

  useEffect(() => {
    let isMounted = true;
    chatService.getConversations().then((res) => {
      if (isMounted && Array.isArray(res)) {
        const mapped = res.map(mapConversation);
        setConvList(mapped);
        const targetUser = typeof window === "undefined"
          ? null
          : new URLSearchParams(window.location.search).get("user");
        const targetName = typeof window === "undefined"
          ? "Candidate"
          : new URLSearchParams(window.location.search).get("name") || "Candidate";
        const existing = mapped.find((conversation) => conversation.receiverId === targetUser);
        const selected = targetUser
          ? existing || {
              id: `pending-${targetUser}`,
              receiverId: targetUser,
              name: targetName,
              avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(targetName)}&background=4B9C93&color=fff&size=100`,
              college: "",
              role: "Student",
              time: "",
              lastMessage: "",
              unread: 0,
            }
          : mapped[0] || null;
        setConvList(existing || !targetUser ? mapped : [selected, ...mapped]);
        setActiveConv(selected);
        if (selected) loadMessages(selected.id).catch(() => {});
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const text = inputText.trim();
    const newMsg = {
      sender: "company",
      text,
      time: "Just now",
    };
    setChatMessages((prev) => [...prev, newMsg]);
    setInputText("");

    if (activeConv) {
      try {
        const response = await chatService.sendMessage(
          text,
          activeConv.receiverId,
          String(activeConv.id).startsWith("pending-") ? null : activeConv.id
        );
        const conversationId = response?.conversationId || response?.data?.conversationId;
        if (conversationId && String(activeConv.id).startsWith("pending-")) {
          const updated = { ...activeConv, id: String(conversationId) };
          setConvList((previous) => previous.map((item) => item.id === activeConv.id ? updated : item));
          setActiveConv(updated);
        }
      } catch {
        // Keep the locally visible message when the backend is temporarily unavailable.
      }
    }
  };

  const handleSelectConversation = (conv) => {
    setActiveConv(conv);
    setConvList((previous) => previous.map((item) => item.id === conv.id ? { ...item, unread: 0 } : item));
    loadMessages(conv.id).catch(() => {});
  };

  const visibleConversations = convList.filter((conversation) =>
    [conversation.name, conversation.college, conversation.role].some((value) => String(value || "").toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-[#F7F9F9] flex">
      <DashboardSidebar />

      <div className="flex-1 md:ml-[220px] ml-0 flex flex-col min-h-screen relative min-w-0 overflow-x-hidden">
        <DashboardHeader />

        <main className="flex-1 p-4 sm:p-8 max-w-6xl mx-auto w-full flex flex-col h-[calc(100vh-80px)]">
          <div className="mb-4">
            <h2 className="text-2xl font-bold text-gray-900">Candidate Messages</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              Direct communication channel with applied students and prospective candidates
            </p>
          </div>

          <div className="flex-1 bg-white rounded-3xl border border-gray-100 shadow-xs overflow-hidden flex flex-col sm:flex-row min-h-[500px]">
            {/* Left: Chat List */}
            <div className="w-full sm:w-80 border-r border-gray-100 flex flex-col">
              <div className="p-4 border-b border-gray-100">
                <div className="relative flex items-center bg-[#F9FAFB] rounded-xl px-3 py-2 border border-gray-200">
                  <Search className="w-4 h-4 text-gray-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search candidate chats..."
                    className="w-full bg-transparent pl-2 text-xs text-gray-800 placeholder:text-gray-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
                {visibleConversations.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    No active candidate chats found.
                  </div>
                ) : (
                  visibleConversations.map((conv) => {
                    const active = activeConv?.id === conv.id;
                    return (
                      <button
                        key={conv.id}
                        onClick={() => handleSelectConversation(conv)}
                        className={`w-full p-4 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                          active ? "bg-[#E6F7F3]/40 border-r-4 border-[#4B9C93]" : "hover:bg-gray-50/60"
                        }`}
                      >
                        <img
                          src={conv.avatar}
                          alt={conv.name}
                          className="w-10 h-10 rounded-full object-cover border border-gray-200 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-gray-900 truncate">
                              {conv.name}
                            </span>
                            <span className="text-[10px] text-gray-400">{conv.time}</span>
                          </div>
                          <p className="text-[11px] text-[#4B9C93] font-semibold truncate">
                            {conv.role}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate mt-0.5">
                            {conv.lastMessage}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Active Chat Window */}
            {activeConv ? (
              <div className="flex-1 flex flex-col bg-[#FAFBFB]">
                {/* Chat Header */}
                <div className="p-3 sm:p-4 bg-white border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={activeConv.avatar}
                      alt={activeConv.name}
                      className="w-10 h-10 rounded-full object-cover border border-gray-200"
                    />
                    <div>
                      <h3 className="font-bold text-sm text-gray-900">{activeConv.name}</h3>
                      <p className="text-xs text-gray-400">{activeConv.college} • {activeConv.role}</p>
                    </div>
                  </div>
                  <Link
                    href={`/company/applications?candidate=${encodeURIComponent(activeConv.receiverId)}`}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#E6F7F3] text-[#4B9C93] hover:bg-[#d8f3ec] transition-colors"
                  >
                    View Application
                  </Link>
                </div>

              {/* Chat History */}
              <div className="flex-1 p-6 overflow-y-auto space-y-4">
                {chatMessages.map((msg, idx) => {
                  const isCompany = msg.sender === "company";
                  return (
                    <div
                      key={msg.id || `${msg.time}-${idx}`}
                      className={`flex flex-col ${isCompany ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-xs font-medium leading-relaxed shadow-2xs ${
                          isCompany
                            ? "bg-[#4B9C93] text-white rounded-br-xs"
                            : "bg-white text-gray-800 border border-gray-100 rounded-bl-xs"
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="text-[9.5px] text-gray-400 mt-1 px-1">
                        {msg.time}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Input Form */}
              <form
                onSubmit={handleSendMessage}
                className="p-4 bg-white border-t border-gray-100 flex items-center gap-3"
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Type an interview update, request, or question..."
                  className="flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2.5 text-xs text-gray-800 focus:outline-none focus:border-[#4B9C93] focus:bg-white transition-all"
                />
                <button
                  type="submit"
                  className="w-9 h-9 rounded-full bg-[#4B9C93] hover:bg-[#3d867e] text-white flex items-center justify-center shrink-0 cursor-pointer shadow-xs transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400 text-xs">
                <MessageSquare className="w-10 h-10 text-gray-300 mb-2" />
                <p className="font-semibold text-gray-600">No conversation selected</p>
                <p className="text-gray-400 mt-1">Select an applicant to review application notes and send updates</p>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
