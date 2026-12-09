import LoginForm from "./login-form";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm registrationEnabled={process.env.APP_ALLOW_SELF_REGISTRATION === "true"} />;
}
