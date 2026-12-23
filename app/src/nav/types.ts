import { NavigationProp, RouteProp, useNavigation, useRoute } from '@react-navigation/native';

type OfChild = { childId: string };
export type Routes = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  Forgot: undefined;
  Main: { screen: 'Map' | 'Alerts' | 'Settings' } | undefined;
  AddChild: undefined;
  Child: OfChild;
  Chip: OfChild & { first?: boolean };
  Places: OfChild;
  Place: OfChild & { zoneId?: string; first?: boolean };
  Family: OfChild;
  Report: OfChild;
  Guide: OfChild;
  Alert: { alertId: string };
  Join: undefined;
  Account: undefined;
  Password: undefined;
  Privacy: undefined;
  Devices: undefined;
  DeleteAccount: undefined;
};
export const useNav = () => useNavigation<NavigationProp<Routes>>();
export const useParams = <K extends keyof Routes>() => useRoute<RouteProp<Routes, K>>().params as NonNullable<Routes[K]>;
