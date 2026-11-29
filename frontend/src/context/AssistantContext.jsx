import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { trackEvent } from '@/lib/analytics';

const AssistantContext = createContext();

export const useAssistant = () => useContext(AssistantContext);

export const AssistantProvider = ({ children }) => {
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);
    const [isListening, setIsListening] = useState(false); // Actively processing command
    const [isWakeWordListening, setIsWakeWordListening] = useState(true); // Passive listening for "VaquaH"
    // The user's choice to listen for the wake phrase at all (kept in this browser).
    const [wakeWordEnabled, setWakeWordEnabledState] = useState(() => {
        try { return localStorage.getItem('vaquah_wake_word') !== 'off'; } catch { return true; }
    });
    const setWakeWordEnabled = (on) => {
        setWakeWordEnabledState(on);
        try { localStorage.setItem('vaquah_wake_word', on ? 'on' : 'off'); } catch { /* storage blocked */ }
    };
    const [isGestureModeEnabled, setIsGestureModeEnabled] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [lastTranscript, setLastTranscript] = useState('');
    const [lastResponse, setLastResponse] = useState('');
    // Full transcript of the current voice session: [{ role, content, actions? }]
    const [conversation, setConversation] = useState([]);
    const [sessionId, setSessionId] = useState(null);
    // Local Whisper model status: { state: 'idle'|'loading'|'ready'|'error', progress }
    const [sttStatus, setSttStatus] = useState({ state: 'idle', progress: 0 });
    const [voiceError, setVoiceError] = useState('');

    // 'idle' | 'listening' | 'processing' | 'speaking' | 'error'
    const [assistantState, setAssistantState] = useState('idle');

    const [permissions, setPermissions] = useState({
        microphone: 'prompt', // 'granted', 'denied', 'prompt'
        camera: 'prompt'
    });

    // Helper to update permissions
    const updatePermission = (type, status) => {
        setPermissions(prev => ({
            ...prev,
            [type]: status
        }));
    };

    // A request said together with the wake phrase ("Hey VaquaH, open my cart"), handed to
    // the voice session so it is answered straight away instead of greeting first.
    const pendingCommandRef = useRef('');
    const takePendingCommand = () => { const c = pendingCommandRef.current; pendingCommandRef.current = ''; return c; };

    // Same for every way in (mic button, wake phrase, home page). When used as an onClick
    // handler the argument is the click event, so only a { command } object is read.
    const openAssistant = (opts) => {
        trackEvent('voice_assistant_opened');
        if (!signedIn) return;
        pendingCommandRef.current = typeof opts?.command === 'string' ? opts.command.trim() : '';
        setSessionId(`voice_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`);
        setConversation([]);
        setLastTranscript('');
        setLastResponse('');
        setVoiceError('');
        setIsAssistantOpen(true);
        setAssistantState('listening');
        setIsListening(true);
        // Pause wake word listening while assistant is open to avoid recursion
        setIsWakeWordListening(false);
    };

    const closeAssistant = () => {
        setIsAssistantOpen(false);
        setAssistantState('idle');
        setIsListening(false);
        // Resume wake word listening
        setIsWakeWordListening(true);
    };

    const toggleGestureMode = () => {
        if (!signedIn) return; // Air Click is for signed-in users only
        setIsGestureModeEnabled(prev => !prev);
    };

    // Voice, Air Click and the wake word are for signed-in users only:
    // signing out closes everything.
    const { user } = useAuth() || {};
    const signedIn = !!user;
    useEffect(() => {
        if (!signedIn) {
            setIsAssistantOpen(false);
            setIsListening(false);
            setIsGestureModeEnabled(false);
            setAssistantState('idle');
        }
    }, [signedIn]);

    const value = {
        isAssistantOpen,
        openAssistant,
        closeAssistant,
        takePendingCommand,
        isListening,
        setIsListening,
        isWakeWordListening: isWakeWordListening && signedIn && wakeWordEnabled,
        setIsWakeWordListening,
        wakeWordEnabled,
        setWakeWordEnabled,
        isGestureModeEnabled,
        toggleGestureMode,
        assistantState,
        setAssistantState,
        permissions,
        updatePermission,
        isMuted,
        setIsMuted,
        lastTranscript,
        setLastTranscript,
        lastResponse,
        setLastResponse,
        conversation,
        setConversation,
        sessionId,
        sttStatus,
        setSttStatus,
        voiceError,
        setVoiceError,
    };

    return (
        <AssistantContext.Provider value={value}>
            {children}
        </AssistantContext.Provider>
    );
};
