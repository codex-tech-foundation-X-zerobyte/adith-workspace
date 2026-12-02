import AuthShell from '@/components/AuthShell';

export default function OauthError() {
  return <AuthShell><div style={{ display: 'grid', gap: 12 }}><h1 style={{ fontSize: 28 }}>This connection request is not valid</h1><p className="mut" style={{ margin: 0 }}>The app did not send a valid request, or it is not registered. Go back to the app and try connecting again.</p></div></AuthShell>;
}
