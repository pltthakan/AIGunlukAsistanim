import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Button,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import {NavigationContainer} from '@react-navigation/native';
import {
  NativeStackScreenProps,
  createNativeStackNavigator,
} from '@react-navigation/native-stack';

// ---------- Tipler ----------

type Sentiment = 'positive' | 'neutral' | 'negative';

type Entry = {
  id: string;
  date: string;
  text: string;
  sentiment: Sentiment;
  summary: string;
  suggestion: string;
};

type RootStackParamList = {
  Daily: undefined;
  History: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

// ---------- Storage ----------

const STORAGE_KEY = '@ai_gunluk_entries';

async function loadEntries(): Promise<Entry[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('loadEntries error', e);
    return [];
  }
}

async function saveEntries(entries: Entry[]) {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (e) {
    console.warn('saveEntries error', e);
  }
}

// ---------- Hugging Face ----------

const HF_API_URL =
  'https://api-inference.huggingface.co/models/saribasmetehan/bert-base-turkish-sentiment-analysis';

const HF_API_KEY = ''; 

async function analyzeWithAI(text: string): Promise<{
  sentiment: Sentiment;
  summary: string;
  suggestion: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (HF_API_KEY) {
    headers['Authorization'] = `Bearer ${HF_API_KEY}`;
  }

  const res = await fetch(HF_API_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({inputs: text}),
  });

  if (!res.ok) {
    console.warn('HF Error:', res.status);
    return {
      sentiment: 'neutral',
      summary: 'Bugünün duygusu nötr görünüyor.',
      suggestion: 'Kendine küçük bir mola vermek iyi olabilir.',
    };
  }

  const data = await res.json();
  let top = null;

  if (Array.isArray(data)) {
    if (Array.isArray(data[0]) && data[0][0]?.label) {
      top = data[0][0];
    } else if (data[0]?.label) {
      top = data[0];
    }
  }

  if (!top) {
    console.warn('Unknown HF response:', data);
    return {
      sentiment: 'neutral',
      summary: 'Bugünün duygusu nötr görünüyor.',
      suggestion: 'Kendine küçük bir mola vermek iyi olabilir.',
    };
  }

  const raw = String(top.label).toUpperCase();

  // MODELİN LABEL TABLOSU:
  // LABEL_0 = Neutral
  // LABEL_1 = Positive
  // LABEL_2 = Negative
  let sentiment: Sentiment = 'neutral';
  if (raw === 'LABEL_1') sentiment = 'positive';
  else if (raw === 'LABEL_2') sentiment = 'negative';

  const summary =
    sentiment === 'positive'
      ? 'Bugün genel olarak olumlu bir gün geçirmişsin.'
      : sentiment === 'negative'
      ? 'Bugün biraz zorlayıcı geçmiş gibi görünüyor.'
      : 'Bugünün duygusu nötr görünüyor.';

  const suggestion =
    sentiment === 'positive'
      ? 'Bu enerjiyi sevdiğin bir aktiviteyle pekiştirebilirsin.'
      : sentiment === 'negative'
      ? 'Kısa bir yürüyüş veya nefes egzersizi iyi gelebilir.'
      : 'Kendine küçük bir mola vermek iyi olabilir.';

  return {sentiment, summary, suggestion};
}

// ---------- Daily Screen ----------

type DailyProps = NativeStackScreenProps<RootStackParamList, 'Daily'> & {
  entries: Entry[];
  onAddEntry: (e: Entry) => void;
};

const DailyScreen: React.FC<DailyProps> = ({navigation, onAddEntry}) => {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState<null | {
    sentiment: Sentiment;
    summary: string;
    suggestion: string;
  }>(null);

  const handleAnalyze = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const result = await analyzeWithAI(text.trim());
      const entry: Entry = {
        id: Date.now().toString(),
        date: new Date().toISOString(),
        text: text.trim(),
        sentiment: result.sentiment,
        summary: result.summary,
        suggestion: result.suggestion,
      };
      onAddEntry(entry);
      setLastResult(result);
      setText('');
    } finally {
      setLoading(false);
    }
  };

  const bgColor =
    lastResult?.sentiment === 'positive'
      ? '#facc15'
      : lastResult?.sentiment === 'negative'
      ? '#4b5563'
      : '#0f172a';

  return (
    <SafeAreaView style={[styles.container, {backgroundColor: bgColor}]}>
      <View style={styles.card}>
        <Text style={styles.title}>AI Günlük Asistanı</Text>
        <Text style={styles.subtitle}>Bugün nasılsın?</Text>

        <TextInput
          style={styles.input}
          placeholder="Bugün nasıl hissediyorsun?"
          placeholderTextColor="#9ca3af"
          multiline
          value={text}
          onChangeText={setText}
        />

        {loading ? (
          <ActivityIndicator />
        ) : (
          <Button title="Analiz Et" onPress={handleAnalyze} />
        )}

        {lastResult && (
          <View style={{marginTop: 16}}>
            <Text style={styles.resultTitle}>
              Duygu: {emojiForSentiment(lastResult.sentiment)}
            </Text>
            <Text style={styles.text}>{lastResult.summary}</Text>
            <Text style={[styles.text, {marginTop: 8}]}>
              Öneri: {lastResult.suggestion}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.historyButton}
          onPress={() => navigation.navigate('History')}>
          <Text style={styles.historyButtonText}>Geçmişi Gör</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

// ---------- History Screen ----------

type HistoryProps = NativeStackScreenProps<RootStackParamList, 'History'> & {
  entries: Entry[];
};

const HistoryScreen: React.FC<HistoryProps> = ({navigation, entries}) => {
  const renderItem = ({item}: {item: Entry}) => {
    const color =
      item.sentiment === 'positive'
        ? '#22c55e'
        : item.sentiment === 'negative'
        ? '#ef4444'
        : '#e5e7eb';

    return (
      <View style={[styles.historyItem, {borderLeftColor: color}]}>
        <Text style={styles.historyDate}>
          {new Date(item.date).toLocaleString()}
        </Text>
        <Text style={styles.historyText}>{item.text}</Text>
        <Text style={styles.historySummary}>{item.summary}</Text>
        <Text style={styles.historySuggestion}>
          Öneri: {item.suggestion}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, {backgroundColor: '#020617'}]}>
      <View style={[styles.card, {flex: 1}]}>
        <Text style={styles.title}>Geçmiş</Text>

        <FlatList
          data={[...entries].reverse()}
          keyExtractor={item => item.id}
          renderItem={renderItem}
        />

        <Button title="Geri Dön" onPress={() => navigation.goBack()} />
      </View>
    </SafeAreaView>
  );
};

// ---------- Yardımcı ----------

function emojiForSentiment(s: Sentiment) {
  if (s === 'positive') return '😊 Pozitif';
  if (s === 'negative') return '😔 Negatif';
  return '😐 Nötr';
}

// ---------- App ----------

function App(): React.JSX.Element {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadEntries().then(data => {
      setEntries(data);
      setLoading(false);
    });
  }, []);

  const handleAddEntry = (e: Entry) => {
    const updated = [...entries, e];
    setEntries(updated);
    saveEntries(updated);
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, {backgroundColor: '#020617'}]}>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen
          name="Daily"
          options={{title: 'AI Günlük Asistanım'}}>
          {props => (
            <DailyScreen
              {...props}
              entries={entries}
              onAddEntry={handleAddEntry}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="History"
          options={{title: 'Geçmiş'}}>
          {props => <HistoryScreen {...props} entries={entries} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

// ---------- Stil ----------

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    padding: 24,
    borderRadius: 16,
    backgroundColor: '#0f172a',
    width: '92%',
    maxWidth: 500,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: 'white',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#a5b4fc',
    marginBottom: 12,
  },
  text: {
    fontSize: 14,
    color: '#e5e7eb',
  },
  input: {
    marginTop: 8,
    marginBottom: 12,
    minHeight: 80,
    borderRadius: 12,
    padding: 12,
    backgroundColor: '#020617',
    color: 'white',
    textAlignVertical: 'top',
  },
  resultTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: 'white',
    marginBottom: 4,
  },
  historyButton: {
    marginTop: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#22c55e',
    alignItems: 'center',
  },
  historyButtonText: {
    color: '#022c22',
    fontWeight: '600',
  },
  historyItem: {
    borderLeftWidth: 4,
    paddingLeft: 8,
    paddingVertical: 8,
    marginBottom: 10,
    borderRadius: 8,
    backgroundColor: '#020617',
  },
  historyDate: {
    fontSize: 12,
    color: '#9ca3af',
    marginBottom: 4,
  },
  historyText: {
    fontSize: 14,
    color: '#e5e7eb',
  },
  historySummary: {
    fontSize: 13,
    color: '#a5b4fc',
    marginTop: 4,
  },
  historySuggestion: {
    fontSize: 13,
    color: '#f97316',
    marginTop: 2,
  },
});

export default App;
