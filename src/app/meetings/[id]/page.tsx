'use client';

import React, { useState, useEffect, use, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useMeetingStore } from '@/lib/context/meeting-store-context';
import { useAgencyStore } from '@/lib/context/agency-store-context';
import { InMeetingInviteModal } from '@/components/meetings/in-meeting-invite-modal';
import { formatDate } from '@/lib/utils';
import {
  ArrowLeft, Clock, AlertCircle, Video, UserPlus, Copy, Check,
  PhoneOff, LogOut, ExternalLink, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Meeting, MeetingParticipant } from '@/lib/types';

/**
 * Meeting room.
 *
 * The video call itself runs on Jitsi (meet.jit.si by default) in its own
 * browser tab: meet.jit.si no longer supports being embedded in other sites.
 * This page is the lobby: it checks you may join, records attendance, and
 * lets the organizer invite people or end the meeting.
 */
export default function MeetingRoomPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <React.Suspense fallback={<RoomSkeleton />}>
      <MeetingRoomContent params={params} />
    </React.Suspense>
  );
}

const STATUS_DOT: Record<string, string> = {
  joined: 'bg-green-500',
  accepted: 'bg-blue-500',
  invited: 'bg-amber-400',
  left: 'bg-gray-400',
  declined: 'bg-red-400',
};

const STATUS_LABEL: Record<string, string> = {
  joined: 'In the meeting',
  accepted: 'Organizer',
  invited: 'Invited',
  left: 'Left',
  declined: 'Declined',
};

function MeetingRoomContent({ params }: { params: Promise<{ id: string }> }) {
  const { id: meetingId } = use(params);
  const router = useRouter();
  const { joinMeeting, endMeeting, leaveMeeting, refreshMeetings } = useMeetingStore();
  const { users, currentUser, canEdit, employeeIdentity } = useAgencyStore();

  const [joinState, setJoinState] = useState<'validating' | 'ready' | 'error' | 'ended'>('validating');
  const [room, setRoom] = useState<{ room_id: string; jitsi_domain: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  const myId = employeeIdentity.profileId || currentUser?.id || '';
  const myName = employeeIdentity.employeeName || currentUser?.name || 'Guest';

  const fetchMeeting = useCallback(async () => {
    try {
      const res = await fetch(`/api/meetings/${meetingId}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.meeting) {
        setMeeting(data.meeting);
        if (data.meeting.status === 'ended' || data.meeting.status === 'cancelled') {
          setJoinState('ended');
        }
      }
    } catch {
      /* keep last known state */
    }
  }, [meetingId]);

  // Check access and record the join once identity is known.
  useEffect(() => {
    if (!employeeIdentity.identified) return;
    let cancelled = false;
    (async () => {
      try {
        const config = await joinMeeting(meetingId, myId, myName);
        if (cancelled) return;
        setRoom(config);
        setJoinState('ready');
        fetchMeeting();
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : 'Could not join the meeting.');
        setJoinState('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [employeeIdentity.identified, meetingId, myId, myName, joinMeeting, fetchMeeting]);

  // Keep the attendee list fresh while the lobby is open.
  useEffect(() => {
    if (joinState !== 'ready') return;
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchMeeting();
    }, 5000);
    return () => clearInterval(interval);
  }, [joinState, fetchMeeting]);

  const videoUrl = room
    ? `https://${room.jitsi_domain}/${encodeURIComponent(room.room_id)}#userInfo.displayName=${encodeURIComponent(JSON.stringify(myName))}`
    : '';

  const openVideo = () => {
    if (!videoUrl) return;
    const win = window.open(videoUrl, '_blank', 'noopener,noreferrer');
    if (!win) toast.error('Your browser blocked the new tab. Allow pop-ups for this site and try again.');
  };

  const handleLeave = async () => {
    await leaveMeeting(meetingId);
    refreshMeetings(myId, true);
    router.push('/meetings');
  };

  const handleEndForAll = async () => {
    if (!confirm('End this meeting for everyone?')) return;
    await endMeeting(meetingId);
    setJoinState('ended');
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setIsCopied(true);
      toast.success('Link copied. Only invited team members can open it.');
      setTimeout(() => setIsCopied(false), 2000);
    } catch {
      toast.error('Could not copy the link.');
    }
  };

  if (joinState === 'validating') {
    return (
      <FullScreenMessage>
        <div className="w-10 h-10 rounded-full border-2 border-gray-200 border-t-gray-900 animate-spin mx-auto" />
        <p className="text-gray-500 text-sm mt-3">Opening the meeting…</p>
      </FullScreenMessage>
    );
  }

  if (joinState === 'error') {
    return (
      <FullScreenMessage>
        <div className="w-12 h-12 rounded-full bg-red-50 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6 text-red-500" />
        </div>
        <h2 className="text-gray-900 font-semibold text-base mt-4">Can&apos;t join this meeting</h2>
        <p className="text-gray-500 text-sm mt-1">{errorMessage}</p>
        <BackLink />
      </FullScreenMessage>
    );
  }

  if (joinState === 'ended') {
    const wasCancelled = meeting?.status === 'cancelled';
    return (
      <FullScreenMessage>
        <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center mx-auto">
          <Video className="w-6 h-6 text-gray-500" />
        </div>
        <h2 className="text-gray-900 font-semibold text-base mt-4">
          {wasCancelled ? 'Meeting cancelled' : 'Meeting ended'}
        </h2>
        <p className="text-gray-500 text-sm mt-1">{meeting?.title || 'Meeting'}</p>
        <BackLink />
      </FullScreenMessage>
    );
  }

  const participants = meeting?.participants || [];
  const isOrganizer = meeting?.organizer_id === myId;
  const canManage = isOrganizer || canEdit;
  const inCall = participants.filter((p) => p.invitation_status === 'joined').length;

  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F7F6F2]">
      {/* Header */}
      <div className="bg-white border-b border-gray-100">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link
            href="/meetings"
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Meetings
          </Link>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyLink}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
            >
              {isCopied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy link'}</span>
            </button>
            {canManage && (
              <button
                onClick={() => setIsInviteOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Invite</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        {/* Meeting card */}
        <div className="bg-white border border-gray-100 rounded-xl p-5 sm:p-6 shadow-2xs">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-xl font-semibold text-gray-900">{meeting?.title ?? 'Meeting'}</h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border bg-green-50 text-green-700 border-green-200">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" /> Live
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-500 flex-wrap">
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {meeting?.scheduled_at
                ? formatDate(meeting.scheduled_at, 'MMM d · h:mm a')
                : 'Started ' + (meeting ? formatDate(meeting.created_at, 'h:mm a') : '')}
              {meeting?.duration_minutes ? ` · ${meeting.duration_minutes} min` : ''}
            </span>
            <span>Organized by <strong className="font-medium text-gray-700">{meeting?.organizer_name}</strong></span>
          </div>
          {meeting?.description && (
            <p className="text-sm text-gray-600 mt-3 whitespace-pre-line">{meeting.description}</p>
          )}

          {/* Join video */}
          <div className="mt-5 pt-5 border-t border-gray-100">
            <button
              onClick={openVideo}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#1C1C1A] text-[#D7FF64] text-sm font-semibold rounded-lg hover:bg-[#2F2F2C] transition-colors cursor-pointer"
            >
              <Video className="w-4 h-4" /> Join video call
              <ExternalLink className="w-3.5 h-3.5 opacity-70" />
            </button>
            <p className="text-xs text-gray-500 mt-3 leading-relaxed">
              The call opens in a new tab. Allow camera and microphone when asked.
              If the call hasn&apos;t started yet, the first person in is asked to sign in
              (Google, GitHub or Facebook) to host it; everyone else joins straight in.
              On a phone, you can join in the browser or the Jitsi Meet app.
            </p>
          </div>
        </div>

        {/* People */}
        <div className="bg-white border border-gray-100 rounded-xl p-5 sm:p-6 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> People ({participants.length})
            </h2>
            {inCall > 0 && <span className="text-xs text-green-700">{inCall} in the meeting now</span>}
          </div>
          <ul className="divide-y divide-gray-50">
            {participants.map((p: MeetingParticipant) => (
              <li key={p.employee_id} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative">
                    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-semibold text-gray-600">
                      {p.employee_name.charAt(0)}
                    </div>
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${STATUS_DOT[p.invitation_status] || 'bg-gray-300'}`}
                    />
                  </div>
                  <span className="text-sm text-gray-900 truncate">
                    {p.employee_name}
                    {p.employee_id === myId && <span className="text-gray-400"> (you)</span>}
                  </span>
                </div>
                <span className="text-xs text-gray-500 shrink-0">
                  {p.employee_id === meeting?.organizer_id ? 'Organizer' : STATUS_LABEL[p.invitation_status] || p.invitation_status}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Leave / end */}
        <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
          <button
            onClick={handleLeave}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 border border-gray-200 bg-white rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Leave meeting
          </button>
          {canManage && (
            <button
              onClick={handleEndForAll}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-red-600 border border-red-200 bg-white rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" /> End for everyone
            </button>
          )}
        </div>
      </div>

      {meeting && (
        <InMeetingInviteModal
          isOpen={isInviteOpen}
          onClose={() => setIsInviteOpen(false)}
          meetingId={meeting.id}
          users={users}
          currentParticipants={participants}
          onInvited={(newParticipants: MeetingParticipant[]) => {
            setMeeting((prev) => (prev ? { ...prev, participants: newParticipants } : prev));
          }}
        />
      )}
    </div>
  );
}

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen min-h-[100dvh] bg-[#F7F6F2] flex items-center justify-center p-4">
      <div className="bg-white border border-gray-100 rounded-2xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xs">
        {children}
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <div className="pt-5">
      <Link
        href="/meetings"
        className="inline-flex items-center gap-2 px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-lg hover:bg-gray-800 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> Back to meetings
      </Link>
    </div>
  );
}

function RoomSkeleton() {
  return (
    <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center">
      <div className="w-8 h-8 rounded-full border-2 border-gray-200 border-t-gray-900 animate-spin" />
    </div>
  );
}
