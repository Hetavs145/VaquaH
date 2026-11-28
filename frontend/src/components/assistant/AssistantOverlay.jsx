import React, { useEffect, useRef, useState } from 'react';
import { useAssistant } from '../../context/AssistantContext';
import VoiceOrb from './VoiceOrb';
import { X, Mic, MicOff, MessageSquareText, Volume2, VolumeX } from 'lucide-react';
import { stopSpeaking } from '../../services/voiceService';

const STATUS = {
    connecting: 'Setting up…',
    listening: 'Listening',
    processing: 'Thinking',
    speaking: 'Speaking',
    idle: 'Mic off',
    error: 'Something went wrong',
};

const DOT = {
    connecting: 'bg-amber-400',
    listening: 'bg-emerald-500 animate-pulse',
    processing: 'bg-sky-500 animate-pulse',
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

    return (
        <div
            data-assistant-overlay
            role="dialog"
            aria-label="VaquaH voice assistant"
            className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-[400px] sm:bottom-6 animate-in fade-in slide-in-from-bottom-6 duration-300"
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
