import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, type StateStorage } from 'zustand/middleware';

/** Shared JSON storage for every persisted Zustand store. */
export const createPersistStorage = <S>(base: StateStorage = AsyncStorage) =>
  createJSONStorage<S>(() => base);
