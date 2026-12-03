import { Redirect } from 'expo-router';

// Keep the existing route, with one shared authentication gate at the home route.
export default function LoginRoute() {
  return <Redirect href="/" />;
}
