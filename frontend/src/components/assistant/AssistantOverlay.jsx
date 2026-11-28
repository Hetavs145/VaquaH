import React, { useEffect, useRef, useState } from 'react';
import { useAssistant } from '../../context/AssistantContext';
import VoiceOrb from './VoiceOrb';
import { X, Mic, MicOff, MessageSquareText, Volume2, VolumeX } from 'lucide-react';
import { stopSpeaking } from '../../services/voiceService';

const STATUS = {
    connecting: 'Setting up…',
    listening: 'Listening',
    processing: 'Thinking',
    acting: 'On it…',
    speaking: 'Speaking',
    idle: 'Mic off',
    error: 'Something went wrong',
};

const DOT = {
    connecting: 'bg-amber-400',
    listening: 'bg-emerald-500 animate-pulse',
    processing: 'bg-sky-500 animate-pulse',
    acting: 'bg-violet-500 animate-pulse',
    speaking: 'bg-sky-500',
    idle: 'bg-slate-300',
    error: 'bg-red-500',
};

const IconButton = ({ onClick, label, className = '', children }) => (
    <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 active:scale-95 ${className}`}
    >
        {children}
    </button>
);

// Is another dialog (e.g. the booking form) open? Then the panel docks beside it.
const useOtherDialogOpen = (active) => {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!active) { setOpen(false); return undefined; }
        const check = () => {
            const other = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
                .some((el) => !el.closest('[data-assistant-overlay]') && el.getBoundingClientRect().width > 0);
            setOpen(other);
        };
        check();
        const mo = new MutationObserver(check);
        mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'role'] });
        return () => mo.disconnect();
    }, [active]);
    return open;
};

const AssistantOverlay = () => {
    const {
        isAssistantOpen,
        closeAssistant,
        assistantState,
        isMuted,
        setIsMuted,
        isListening,
        setIsListening,
        conversation,
        voiceError,
    } = useAssistant();
    const [showTranscript, setShowTranscript] = useState(false);
    const scrollRef = useRef(null);
    const docked = useOtherDialogOpen(isAssistantOpen);

    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, [conversation, showTranscript]);

    useEffect(() => {
        if (!isAssistantOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeAssistant(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isAssistantOpen, closeAssistant]);

    useEffect(() => { if (!isAssistantOpen) setShowTranscript(false); }, [isAssistantOpen]);

    if (!isAssistantOpen) return null;

    const state = voiceError ? 'error' : assistantState;
    const lastAssistant = [...conversation].reverse().find((m) => m.role === 'assistant');
    const lastUser = [...conversation].reverse().find((m) => m.role === 'user');
    const caption =
        voiceError ||
        (state === 'connecting' ? 'One moment while I get ready' : null) ||
        (state === 'processing' && lastUser ? lastUser.content : null) ||
        lastAssistant?.content ||
        'Ask me anything, or tell me where to go on the site.';
    const captionIsUser = !voiceError && state === 'processing' && lastUser;

    // Compact card docked next to an open form (right side on desktop, top bar on phones),
    // above the form's backdrop and clickable, so the user sees what the agent is doing.
    if (docked) {
        return (
            <div
                data-assistant-overlay
                data-clarity-mask="true"
                role="dialog"
                aria-label="VaquaH voice assistant"
                style={{ pointerEvents: 'auto' }}
                className="fixed z-[100] inset-x-3 top-3 sm:inset-x-auto sm:top-1/2 sm:right-4 sm:-translate-y-1/2 sm:w-[220px] animate-in fade-in slide-in-from-right-4 duration-300"
            >
                <div className="flex sm:flex-col items-center gap-3 sm:gap-2 rounded-3xl border border-slate-200/80 bg-white/95 p-3 sm:p-4 shadow-[0_18px_50px_-12px_rgba(15,23,42,0.45)] backdrop-blur-xl">
                    <button type="button" onClick={() => { stopSpeaking(); setIsListening(true); }} className="shrink-0 rounded-full focus:outline-none [-webkit-tap-highlight-color:transparent] -m-3 sm:-m-2" aria-label="Tap to talk">
                        <VoiceOrb state={state} size={44} />
                    </button>
                    <div className="min-w-0 flex-1 sm:text-center">
                        <div className="flex items-center gap-1.5 sm:justify-center" aria-live="polite">
                            <span className={`h-1.5 w-1.5 rounded-full ${DOT[state] || DOT.idle}`} />
                            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{STATUS[state] || 'Ready'}</span>
                        </div>
                        <p key={caption} className={`mt-0.5 line-clamp-2 sm:line-clamp-4 text-[13px] leading-snug animate-in fade-in duration-300 ${captionIsUser ? 'italic text-slate-400' : 'text-slate-700'}`}>
                            {caption}
                        </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 sm:mt-1">
                        <IconButton
                            onClick={() => setIsListening((l) => !l)}
                            label={isListening ? 'Mute microphone' : 'Unmute microphone'}
                            className={`!h-9 !w-9 ${isListening ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-slate-900 text-white hover:bg-slate-800'}`}
                        >
                            {isListening ? <Mic size={16} /> : <MicOff size={16} />}
                        </IconButton>
                        <IconButton onClick={closeAssistant} label="End conversation" className="!h-9 !w-9 bg-red-500 text-white hover:bg-red-600">
                            <X size={16} strokeWidth={2.5} />
                        </IconButton>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            data-assistant-overlay
            data-clarity-mask="true"
            role="dialog"
            aria-label="VaquaH voice assistant"
            style={{ pointerEvents: 'auto' }}
            className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-[400px] sm:bottom-6 animate-in fade-in slide-in-from-bottom-6 duration-300"
        >
            <div className="overflow-hidden rounded-[28px] border border-slate-200/80 bg-white/95 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.35)] backdrop-blur-xl">
                {/* Transcript */}
                <div
                    className={`grid transition-[grid-template-rows] duration-300 ease-out ${showTranscript ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
                >
                    <div className="min-h-0 overflow-hidden">
                        <div ref={scrollRef} className="max-h-[38vh] space-y-2 overflow-y-auto border-b border-slate-100 px-4 py-3">
                            {conversation.length === 0 ? (
                                <p className="py-4 text-center text-sm text-slate-400">Your conversation will appear here.</p>
                            ) : conversation.map((m, i) => (
                                <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                    <div
                                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[13.5px] leading-snug ${m.role === 'user'
                                            ? 'rounded-br-md bg-slate-900 text-white'
                                            : 'rounded-bl-md bg-slate-100 text-slate-800'}`}
                                    >
                                        {m.content}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Header */}
                <div className="flex items-center justify-between px-4 pt-3.5">
                    <div className="flex items-center gap-2" aria-live="polite">
                        <span className={`h-2 w-2 rounded-full ${DOT[state] || DOT.idle}`} />
                        <span className="text-[13px] font-medium text-slate-600">{STATUS[state] || 'Ready'}</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => { setIsMuted((m) => !m); if (!isMuted) stopSpeaking(); }}
                            className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                            aria-label={isMuted ? 'Turn voice replies on' : 'Turn voice replies off'}
                            title={isMuted ? 'Turn voice replies on' : 'Turn voice replies off'}
                        >
                            {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowTranscript((v) => !v)}
                            className={`rounded-full p-2 transition-colors hover:bg-slate-100 ${showTranscript ? 'text-sky-600' : 'text-slate-400 hover:text-slate-700'}`}
                            aria-label={showTranscript ? 'Hide transcript' : 'Show transcript'}
                            title={showTranscript ? 'Hide transcript' : 'Show transcript'}
                        >
                            <MessageSquareText size={18} />
                        </button>
                    </div>
                </div>

                {/* Orb */}
                <button
                    type="button"
                    onClick={() => { stopSpeaking(); setIsListening(true); }}
                    className="mx-auto -my-4 block rounded-full focus:outline-none [-webkit-tap-highlight-color:transparent]"
                    aria-label="Tap to talk"
                >
                    <VoiceOrb state={state} size={124} />
                </button>

                {/* Caption */}
                <p
                    key={caption}
                    className={`mx-auto line-clamp-3 min-h-[44px] max-w-[320px] px-4 text-center text-[15px] leading-relaxed animate-in fade-in duration-300 ${captionIsUser ? 'italic text-slate-400' : 'text-slate-700'}`}
                >
                    {caption}
                </p>

                {/* Controls */}
                <div className="flex items-center justify-center gap-5 pb-5 pt-4">
                    <IconButton
                        onClick={() => setIsListening((l) => !l)}
                        label={isListening ? 'Mute microphone' : 'Unmute microphone'}
                        className={isListening ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-slate-900 text-white hover:bg-slate-800'}
                    >
                        {isListening ? <Mic size={20} /> : <MicOff size={20} />}
                    </IconButton>
                    <IconButton
                        onClick={closeAssistant}
                        label="End conversation"
                        className="bg-red-500 text-white shadow-lg shadow-red-500/30 hover:bg-red-600"
                    >
                        <X size={22} strokeWidth={2.5} />
                    </IconButton>
                </div>
            </div>
        </div>
    );
};

export default AssistantOverlay;
