import { StyleSheet } from 'react-native';

export const C = {
  blue: '#1565C0',
  dark: '#12161C',
  card: '#1C232D',
  line: '#2E3846',
  text: '#FFFFFF',
  soft: '#AAB4C3',
  red: '#D32F2F',
  orange: '#EF6C00',
  green: '#2E7D32',
};

// Grandes zones tactiles : l'application s'utilise en voiture.
export const S = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 14, padding: 12, elevation: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: C.text, fontSize: 18, fontWeight: '700' },
  text: { color: C.text, fontSize: 16 },
  soft: { color: C.soft, fontSize: 14 },
  input: { backgroundColor: C.dark, color: C.text, borderRadius: 10, paddingHorizontal: 12, fontSize: 17, minHeight: 48 },
  screen: { flex: 1, backgroundColor: C.dark, padding: 12, gap: 10 },
  item: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
});
