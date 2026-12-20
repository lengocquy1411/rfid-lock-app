import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Alert,
  TextInput,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ref, onValue, push, remove, set, query, orderByChild } from 'firebase/database';
import { db } from './firebaseConfig';

export interface UnlockLog {
  id: string;
  uid: string;
  owner?: string;
  status: 'success' | 'failed';
  timestamp: number;
  timeText?: string;
}

export interface AllowedCard {
  key: string;
  uid: string;
  owner: string;
  addedAt: number;
}

type TabType = 'logs' | 'cards';
type FilterType = 'all' | 'success' | 'failed';

function formatTime(ms: number): string {
  return new Date(ms).toLocaleString('vi-VN', {
    hour12: false,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function normalizeUid(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, ' ');
}

function uidToKey(uid: string): string {
  return normalizeUid(uid).replace(/[^A-Z0-9]/g, '_');
}

export default function App() {
  const [tab, setTab] = useState<TabType>('logs');
  const [logs, setLogs] = useState<UnlockLog[]>([]);
  const [cards, setCards] = useState<AllowedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>('all');
  const [unlocking, setUnlocking] = useState(false);

  const [newUid, setNewUid] = useState('');
  const [newOwner, setNewOwner] = useState('');

  useEffect(() => {
    const logsQuery = query(ref(db, 'rfid_logs'), orderByChild('timestamp'));
    const unsubLogs = onValue(
      logsQuery,
      (snapshot) => {
        const data = snapshot.val();
        if (!data) {
          setLogs([]);
          setLoading(false);
          return;
        }
        const parsed: UnlockLog[] = Object.entries(data).map(([id, value]: [string, any]) => ({
          id,
          uid: value.uid ?? 'N/A',
          owner: value.owner ?? (value.status === 'success' ? 'Thẻ hợp lệ' : 'Thẻ lạ'),
          status: value.status === 'success' ? 'success' : 'failed',
          timestamp: Number(value.timestamp) || Date.now(),
          timeText: value.timeText,
        }));
        parsed.sort((a, b) => b.timestamp - a.timestamp);
        setLogs(parsed);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubCards = onValue(ref(db, 'allowed_cards'), (snapshot) => {
      const data = snapshot.val();
      if (!data) {
        setCards([]);
        return;
      }
      const parsed: AllowedCard[] = Object.entries(data).map(([key, value]: [string, any]) => ({
        key,
        uid: value.uid ?? key,
        owner: value.owner ?? 'Chưa đặt tên',
        addedAt: Number(value.addedAt) || Date.now(),
      }));
      parsed.sort((a, b) => b.addedAt - a.addedAt);
      setCards(parsed);
    });

    const unsubCmd = onValue(ref(db, 'remote_command/unlock'), (snapshot) => {
      setUnlocking(snapshot.val() === true);
    });

    return () => {
      unsubLogs();
      unsubCards();
      unsubCmd();
    };
  }, []);

  const stats = useMemo(() => {
    const success = logs.filter((l) => l.status === 'success').length;
    return { total: logs.length, success, failed: logs.length - success };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (filter === 'all') return logs;
    return logs.filter((l) => l.status === filter);
  }, [logs, filter]);

  const handleRemoteUnlock = async () => {
    const now = Date.now();
    await set(ref(db, 'remote_command'), {
      unlock: true,
      requestedBy: 'App Android',
      updatedAt: now,
    });
    await push(ref(db, 'rfid_logs'), {
      uid: 'REMOTE',
      owner: 'Mở từ xa (App)',
      status: 'success',
      timestamp: now,
      timeText: formatTime(now),
    });
    Alert.alert('Đã gửi lệnh', 'Đã gửi yêu cầu mở khóa tới ESP32.');
  };

  const handleAddCard = async () => {
    const uid = normalizeUid(newUid);
    const owner = newOwner.trim();
    if (!uid || !owner) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập đầy đủ mã UID và tên chủ thẻ.');
      return;
    }
    const key = uidToKey(uid);
    await set(ref(db, `allowed_cards/${key}`), {
      uid,
      owner,
      addedAt: Date.now(),
    });
    setNewUid('');
    setNewOwner('');
  };

  const handleDeleteCard = (card: AllowedCard) => {
    Alert.alert('Xóa thẻ', `Xóa thẻ "${card.owner}" (${card.uid})?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          await remove(ref(db, `allowed_cards/${card.key}`));
        },
      },
    ]);
  };

  const handleClearLogs = () => {
    Alert.alert('Xác nhận', 'Xóa toàn bộ lịch sử mở khóa?', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          await remove(ref(db, 'rfid_logs'));
        },
      },
    ]);
  };

  const renderLogItem = ({ item }: { item: UnlockLog }) => {
    const isSuccess = item.status === 'success';
    return (
      <View style={styles.card}>
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: isSuccess ? '#DCFCE7' : '#FEE2E2' },
          ]}
        >
          <Ionicons
            name={isSuccess ? 'lock-open-outline' : 'close-circle-outline'}
            size={22}
            color={isSuccess ? '#15803D' : '#B91C1C'}
          />
        </View>
        <View style={styles.cardBody}>
          <View style={styles.cardHeader}>
            <Text style={styles.ownerText}>{item.owner}</Text>
            <View
              style={[
                styles.badge,
                { backgroundColor: isSuccess ? '#DCFCE7' : '#FEE2E2' },
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  { color: isSuccess ? '#15803D' : '#B91C1C' },
                ]}
              >
                {isSuccess ? 'Thành công' : 'Thất bại'}
              </Text>
            </View>
          </View>
          <Text style={styles.uidText}>UID: {item.uid}</Text>
          <View style={styles.timeRow}>
            <Ionicons name="time-outline" size={14} color="#64748B" />
            <Text style={styles.timeText}>{item.timeText || formatTime(item.timestamp)}</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderCardItem = ({ item }: { item: AllowedCard }) => (
    <View style={styles.card}>
      <View style={[styles.iconCircle, { backgroundColor: '#DBEAFE' }]}>
        <Ionicons name="card-outline" size={22} color="#1D4ED8" />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.ownerText}>{item.owner}</Text>
        <Text style={styles.uidText}>UID: {item.uid}</Text>
        <Text style={styles.timeText}>Thêm lúc: {formatTime(item.addedAt)}</Text>
      </View>
      <TouchableOpacity onPress={() => handleDeleteCard(item)} style={styles.deleteIconBtn}>
        <Ionicons name="trash-outline" size={20} color="#EF4444" />
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      <View style={styles.header}>
        <View>
          <Text style={styles.title}>RFID Smart Lock</Text>
          <Text style={styles.subtitle}>ESP32 • RC522 • Firebase</Text>
        </View>
        {tab === 'logs' && (
          <TouchableOpacity onPress={handleClearLogs} style={styles.clearBtn}>
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.remoteWrap}>
        <TouchableOpacity
          style={[styles.remoteBtn, unlocking && styles.remoteBtnActive]}
          onPress={handleRemoteUnlock}
          disabled={unlocking}
        >
          <Ionicons
            name={unlocking ? 'sync-outline' : 'lock-open'}
            size={20}
            color="#FFFFFF"
          />
          <Text style={styles.remoteBtnText}>
            {unlocking ? 'Đang gửi lệnh mở cửa...' : 'Mở cửa từ xa'}
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'logs' ? (
        <>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statNumber}>{stats.total}</Text>
              <Text style={styles.statLabel}>Tổng lượt</Text>
            </View>
            <View style={[styles.statBox, styles.statSuccess]}>
              <Text style={[styles.statNumber, { color: '#15803D' }]}>{stats.success}</Text>
              <Text style={styles.statLabel}>Thành công</Text>
            </View>
            <View style={[styles.statBox, styles.statFailed]}>
              <Text style={[styles.statNumber, { color: '#B91C1C' }]}>{stats.failed}</Text>
              <Text style={styles.statLabel}>Thất bại</Text>
            </View>
          </View>

          <View style={styles.filterRow}>
            {(['all', 'success', 'failed'] as FilterType[]).map((type) => (
              <TouchableOpacity
                key={type}
                style={[styles.filterBtn, filter === type && styles.filterBtnActive]}
                onPress={() => setFilter(type)}
              >
                <Text
                  style={[
                    styles.filterText,
                    filter === type && styles.filterTextActive,
                  ]}
                >
                  {type === 'all' ? 'Tất cả' : type === 'success' ? 'Thành công' : 'Thất bại'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {loading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={filteredLogs}
              keyExtractor={(item) => item.id}
              renderItem={renderLogItem}
              contentContainerStyle={{ padding: 16, paddingBottom: 130 }}
              ListEmptyComponent={
                <Text style={styles.emptyText}>Chưa có dữ liệu quét thẻ nào.</Text>
              }
            />
          )}
        </>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={styles.formBox}>
            <Text style={styles.formTitle}>Thêm thẻ hợp lệ mới</Text>
            <TextInput
              style={styles.input}
              placeholder="Mã UID (VD: DE AD BE EF)"
              value={newUid}
              onChangeText={setNewUid}
              autoCapitalize="characters"
            />
            <TextInput
              style={styles.input}
              placeholder="Tên chủ thẻ (VD: Lê Ngọc Quý)"
              value={newOwner}
              onChangeText={setNewOwner}
            />
            <TouchableOpacity style={styles.addBtn} onPress={handleAddCard}>
              <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />
              <Text style={styles.addBtnText}>Lưu thẻ</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={cards}
            keyExtractor={(item) => item.key}
            renderItem={renderCardItem}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 130 }}
            ListEmptyComponent={
              <Text style={styles.emptyText}>Chưa có thẻ hợp lệ nào được lưu.</Text>
            }
          />
        </View>
      )}

      <View style={styles.tabBar}>
        <TouchableOpacity style={styles.tabItem} onPress={() => setTab('logs')}>
          <Ionicons
            name={tab === 'logs' ? 'time' : 'time-outline'}
            size={22}
            color={tab === 'logs' ? '#2563EB' : '#64748B'}
          />
          <Text style={[styles.tabLabel, tab === 'logs' && styles.tabLabelActive]}>
            Nhật ký
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabItem} onPress={() => setTab('cards')}>
          <Ionicons
            name={tab === 'cards' ? 'card' : 'card-outline'}
            size={22}
            color={tab === 'cards' ? '#2563EB' : '#64748B'}
          />
          <Text style={[styles.tabLabel, tab === 'cards' && styles.tabLabelActive]}>
            Thẻ hợp lệ ({cards.length})
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 6 : 0,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 2 },
  clearBtn: { padding: 8, borderRadius: 10, backgroundColor: '#FEE2E2' },
  remoteWrap: { paddingHorizontal: 16, marginBottom: 8 },
  remoteBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#16A34A',
    paddingVertical: 13,
    borderRadius: 12,
  },
  remoteBtnActive: { backgroundColor: '#0EA5E9' },
  remoteBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 6 },
  statBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statSuccess: { borderColor: '#BBF7D0' },
  statFailed: { borderColor: '#FECACA' },
  statNumber: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  statLabel: { fontSize: 12, color: '#64748B', marginTop: 2 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginTop: 12 },
  filterBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#E2E8F0',
  },
  filterBtnActive: { backgroundColor: '#2563EB' },
  filterText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  filterTextActive: { color: '#FFFFFF' },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  cardBody: { flex: 1 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ownerText: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  uidText: { fontSize: 13, color: '#475569', marginTop: 3 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  timeText: { fontSize: 12, color: '#64748B' },
  deleteIconBtn: { padding: 8 },
  formBox: {
    backgroundColor: '#FFFFFF',
    margin: 16,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  formTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  addBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2563EB',
    paddingVertical: 11,
    borderRadius: 10,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  emptyText: { textAlign: 'center', color: '#94A3B8', marginTop: 30 },
  tabBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    paddingBottom: Platform.OS === 'android' ? 52 : 12,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2 },
  tabLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  tabLabelActive: { color: '#2563EB' },
});
