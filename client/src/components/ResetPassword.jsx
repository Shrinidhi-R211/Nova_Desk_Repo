import { Link } from "react-router";
import SetPasswordForm from "./SetPasswordForm";

export default function ResetPassword() {
    return (
        <SetPasswordForm
            endpoint="/api/auth/reset-password"
            title="Set a new password"
            subtitle="Choose a new password for your NovaDesk account."
            buttonText="Update password"
            help={<>Link expired? <Link to="/forgot-password">Request a new one</Link></>}
        />
    );
}
