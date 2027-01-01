import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, Text } from 'react-native';
import { C } from './theme.ts';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

type Look = { color?: string; active?: boolean; grow?: boolean };

function Base(props: Look & { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      style={({ pressed }) => ({
        backgroundColor: props.color ?? (props.active ? C.blue : C.line),
        borderRadius: 12,
        minHeight: 48,
        minWidth: 48,
        paddingHorizontal: 10,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
        flexGrow: props.grow ? 1 : 0,
        elevation: 4,
      })}
    >
      {props.children}
    </Pressable>
  );
}

export function Button(props: Look & { label: string; onPress: () => void }) {
  return (
    <Base {...props}>
      <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{props.label}</Text>
    </Base>
  );
}

/** Bouton à icône ; label sert à l'accessibilité. */
export function IconButton(props: Look & { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Base {...props}>
      <MaterialCommunityIcons name={props.icon} size={26} color={C.text} />
    </Base>
  );
}
