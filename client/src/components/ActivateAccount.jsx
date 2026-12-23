import SetPasswordForm from "./SetPasswordForm";

export default function ActivateAccount() {
    return (
        <SetPasswordForm
            endpoint="/api/auth/activate"
            title="Activate your account"
            subtitle="Choose a password to finish setting up your NovaDesk account."
            buttonText="Activate account"
            help="Link expired? Ask the person who invited you to send a new one."
        />
    );
}
