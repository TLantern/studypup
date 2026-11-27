import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

export const PENDING_MEETING_KEY = '@studypup/pending_meeting_transcript';
import { Ionicons } from '@expo/vector-icons';
import {
  DEEP_BLACK,
  OFF_WHITE,
  ACCENT_BLUE,
  SUBTITLE_GRAY,
  SF_PRO,
} from '@/lib/onboarding-theme';
import { useAuth } from '@/lib/auth-store';
import {
  useMeetingSession,
  assembleTranscript,
  SPEAKER_COLORS,
  type TranscriptChunk,
} from '@/lib/useMeetingSession';

function ChunkRow({ chunk }: { chunk: TranscriptChunk }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, []);
  const color = SPEAKER_COLORS[parseInt(chunk.speaker, 10) % SPEAKER_COLORS.length];
  return (
    <Animated.View
      style={[
        styles.chunkRow,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        },
      ]}
    >
      <View style={[styles.speakerDot, { backgroundColor: color }]} />
      <View style={styles.chunkTextWrap}>
        <Text style={[styles.speakerLabel, { color }]}>
          {chunk.speakerName || `Speaker ${parseInt(chunk.speaker, 10) + 1}`}
        </Text>
        <Text style={styles.chunkText}>{chunk.text}</Text>
      </View>
    </Animated.View>
  );
}

const MEET_PREFIX = 'https://meet.google.com/';

export default function CaptureMeetingScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const scrollRef = useRef<ScrollView>(null);

  const {
    sessionId,
    status,
    chunks,
    createSession,
    startListening,
    startBot,
    endSession,
  } = useMeetingSession(user?.uid ?? 'anonymous');

  const [isCreating, setIsCreating] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [meetingUrl, setMeetingUrl] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [botSent, setBotSent] = useState(false);

  const handleSendBot = async () => {
    const raw = meetingUrl.trim();
    // Full links (Zoom/Teams/Meet) are used as-is; otherwise treat input as a Meet code
    const url = /^https?:\/\//i.test(raw) ? raw : `${MEET_PREFIX}${raw}`;
    if (!/^https:\/\//i.test(url) || url === MEET_PREFIX) {
      Alert.alert('Invalid code', 'Enter the Google Meet code (e.g. abc-defg-hij) or paste a full meeting link.');
      return;
    }
    setIsJoining(true);
    try {
      await startBot(url);
      setBotSent(true);
    } catch (e: any) {
      Alert.alert('Could not send bot', e?.message ?? 'Please try again.');
    } finally {
      setIsJoining(false);
    }
  };

  // ── AppState monitoring — detect backgrounding which kills WS/Firebase ──────
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      console.log('[capture-meeting] AppState changed →', nextState, '— chunks so far:', chunks.length);
      if (nextState === 'background' || nextState === 'inactive') {
        console.warn('[capture-meeting] ⚠️  App moved to background — WS and Firebase listener may pause');
      } else if (nextState === 'active') {
        console.log('[capture-meeting] App returned to foreground');
      }
    });
    return () => sub.remove();
  }, [chunks.length]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setIsCreating(true);
      console.log('[capture-meeting] Initialising session…');
      try {
        const id = await createSession();
        console.log('[capture-meeting] Session created:', id.slice(0, 8).toUpperCase());
        if (!cancelled) startListening(id);
      } catch (e: any) {
        console.error('[capture-meeting] ❌ Session creation failed:', e?.message);
        if (!cancelled) {
          Alert.alert('Error', 'Could not create meeting session. Check your connection.');
        }
      } finally {
        if (!cancelled) setIsCreating(false);
      }
    };
    init();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (chunks.length > 0) {
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    }
  }, [chunks.length]);

  const handleEndMeeting = () => {
    if (isEnding) return;
    if (chunks.length === 0) {
      Alert.alert(
        'No transcript yet',
        'No spoken content was captured. End meeting anyway?',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'End anyway', style: 'destructive', onPress: doEndMeeting },
        ],
      );
      return;
    }
    doEndMeeting();
  };

  const doEndMeeting = async () => {
    setIsEnding(true);
    console.log(`[capture-meeting] Ending meeting — ${chunks.length} chunk(s) collected`);
    try {
      await endSession();
      const transcript = assembleTranscript(chunks);
      const dateStr = new Date().toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      });
      await AsyncStorage.setItem(PENDING_MEETING_KEY, JSON.stringify({
        transcript,
        name: `Meeting — ${dateStr}`,
      }));
      router.replace(process.env.EXPO_PUBLIC_VIRAL_MODE === 'true' ? '/viral-professional-home' : '/professional-home');
    } catch (e: any) {
      console.error('[capture-meeting] ❌ End meeting failed:', e?.message);
      Alert.alert('Error', 'Could not save transcript. Please try again.');
      setIsEnding(false);
    }
  };


  const statusLabel: Record<string, string> = {
    idle: 'Initializing…',
    waiting: botSent ? 'Bot joining meeting…' : 'Waiting for meeting link',
    active: 'Recording',
    ended: 'Ended',
    error: 'Error',
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={12}>
          <Ionicons name="chevron-back" size={26} color={DEEP_BLACK} />
        </Pressable>
        <Text style={styles.title}>Capture Meeting</Text>
        <View style={{ width: 40 }} />
      </View>

      {isCreating ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={ACCENT_BLUE} />
          <Text style={styles.loadingText}>Creating session…</Text>
        </View>
      ) : (
        <>
          <View style={styles.codeCard}>
            <Text style={styles.codeLabel}>Meeting Link</Text>
            <View style={[styles.linkRow, botSent && { opacity: 0.6 }]}>
              {!/^https?:\/\//i.test(meetingUrl.trim()) && (
                <Text style={styles.linkPrefix}>meet.google.com/</Text>
              )}
              <TextInput
                style={styles.linkInput}
                value={meetingUrl}
                onChangeText={setMeetingUrl}
                placeholder="abc-defg-hij"
                placeholderTextColor={SUBTITLE_GRAY}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!botSent}
              />
            </View>
            <Text style={styles.codeHint}>
              {botSent
                ? 'Notario Notetaker is joining. Admit it from the meeting waiting room if prompted.'
                : 'A notetaker bot will join your Zoom, Meet, or Teams call and transcribe it.'}
            </Text>
            {!botSent && (
              <Pressable
                style={[styles.joinBtn, (isJoining || !sessionId) && styles.endBtnDisabled]}
                onPress={handleSendBot}
                disabled={isJoining || !sessionId}
              >
                {isJoining
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.endBtnText}>Send Bot to Meeting</Text>}
              </Pressable>
            )}
          </View>

          <View style={[styles.statusPill, status === 'active' && styles.statusPillActive]}>
            {status === 'active' && <View style={styles.recordDot} />}
            <Text style={[styles.statusText, status === 'active' && styles.statusTextActive]}>
              {statusLabel[status] ?? status}
            </Text>
          </View>

          <View style={styles.transcriptBorder}>
          <ScrollView
            ref={scrollRef}
            style={styles.transcriptScroll}
            contentContainerStyle={styles.transcriptContent}
            showsVerticalScrollIndicator={false}
          >
            {chunks.length === 0 && status === 'waiting' && (
              <Text style={styles.emptyTranscript}>
                Transcript will appear here once the bot is in the meeting and people start talking.
              </Text>
            )}
            {chunks.map((chunk) => <ChunkRow key={chunk.id} chunk={chunk} />)}
          </ScrollView>
          </View>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
            <Pressable
              style={[styles.endBtn, isEnding && styles.endBtnDisabled]}
              onPress={handleEndMeeting}
              disabled={isEnding}
            >
              {isEnding
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.endBtnText}>End Meeting & Generate Notes</Text>
              }
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: OFF_WHITE },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  backBtn: { padding: 4 },
  title: {
    flex: 1, textAlign: 'center',
    fontFamily: SF_PRO, fontSize: 18,
    fontWeight: '600', color: DEEP_BLACK,
  },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  loadingText: { fontFamily: SF_PRO, fontSize: 16, color: SUBTITLE_GRAY },
  codeCard: {
    margin: 20, padding: 20,
    backgroundColor: '#fff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    gap: 8,
  },
  codeLabel: {
    fontFamily: SF_PRO, fontSize: 13, color: SUBTITLE_GRAY,
    textTransform: 'uppercase', letterSpacing: 1,
  },
  codeValue: {
    fontFamily: SF_PRO, fontSize: 36, fontWeight: '700',
    color: DEEP_BLACK, letterSpacing: 6,
  },
  codeHint: {
    fontFamily: SF_PRO, fontSize: 14, color: SUBTITLE_GRAY,
    textAlign: 'center', lineHeight: 20,
  },
  linkRow: {
    alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)', borderRadius: 12,
    paddingHorizontal: 12,
  },
  linkPrefix: { fontFamily: SF_PRO, fontSize: 15, color: SUBTITLE_GRAY },
  linkInput: {
    flex: 1, fontFamily: SF_PRO, fontSize: 15, color: DEEP_BLACK,
    paddingVertical: 12,
  },
  joinBtn: {
    alignSelf: 'stretch', backgroundColor: DEEP_BLACK, borderRadius: 14,
    paddingVertical: 14, alignItems: 'center', justifyContent: 'center', minHeight: 48,
  },
  statusPill: {
    flexDirection: 'row', alignItems: 'center',
    alignSelf: 'center', gap: 8,
    paddingVertical: 6, paddingHorizontal: 16,
    backgroundColor: '#E8E8E8', borderRadius: 20, marginBottom: 12,
  },
  statusPillActive: { backgroundColor: '#FEE2E2' },
  recordDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' },
  statusText: { fontFamily: SF_PRO, fontSize: 13, color: SUBTITLE_GRAY },
  statusTextActive: { color: '#EF4444', fontWeight: '600' },
  transcriptBorder: {
    flex: 1, marginHorizontal: 20, borderRadius: 16,
    overflow: 'hidden',
  },
  transcriptScroll: { flex: 1, paddingHorizontal: 12 },
  transcriptContent: { paddingBottom: 24, gap: 12 },
  emptyTranscript: {
    fontFamily: SF_PRO, fontSize: 15, color: SUBTITLE_GRAY,
    textAlign: 'center', marginTop: 40, lineHeight: 22,
  },
  chunkRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  speakerDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  chunkTextWrap: { flex: 1 },
  speakerLabel: {
    fontFamily: SF_PRO, fontSize: 11, fontWeight: '600',
    marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.5,
  },
  chunkText: { fontFamily: SF_PRO, fontSize: 15, color: DEEP_BLACK, lineHeight: 22 },
  footer: { paddingHorizontal: 20, paddingTop: 12, backgroundColor: OFF_WHITE },
  endBtn: {
    backgroundColor: DEEP_BLACK,
    borderRadius: 16, paddingVertical: 16,
    alignItems: 'center', justifyContent: 'center', minHeight: 56,
  },
  endBtnDisabled: { opacity: 0.5 },
  endBtnText: { fontFamily: SF_PRO, fontSize: 17, fontWeight: '600', color: '#fff' },
});
