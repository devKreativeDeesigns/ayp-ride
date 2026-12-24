/**
 * Board 18 · Payout account.
 *
 * Two things this screen must say out loud, because the server does:
 *
 * 1. **Saving clears the verification tick.** Support verified the numbers
 *    they were shown, and these are different numbers. Keeping the tick
 *    through an edit would be the one way to point a verified rider's wages
 *    somewhere else with nobody looking at it. `change_note` says so, and it
 *    is shown *before* the rider edits, not after.
 * 2. **A bank account is not paid by the batch.** The platform sends to mobile
 *    money only. Letting a rider save a bank account as their only account,
 *    with nothing said, is how a rider waits a fortnight for a transfer that
 *    was never going to come.
 */
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import {
  Body,
  Card,
  CardTitle,
  ErrorCard,
  Loading,
  MetaLabel,
  Pill,
  PrimaryButton,
  Row,
} from "@/components/kit";
import { AppBarScreen } from "@/components/AppBar";
import { useTheme } from "@/theme";
import { useRiderAuth } from "@/context/RiderAuthContext";
import { qk, useApiQuery } from "@/lib/useApi";
import {
  fetchPayoutAccounts,
  savePayoutAccount,
  type PayoutAccountKind,
} from "@/lib/riderEarningsApi";

/** Carried on the bar in both states, so a slow load still says what this is. */
const SUBTITLE =
  "Where the platform sends your pool-job earnings. Make sure the name matches your ID, or the transfer will bounce.";

export default function PayoutAccountScreen() {
  const t = useTheme();
  const router = useRouter();
  const { api } = useRiderAuth();

  const { data, error, loading, refreshing, reload } = useApiQuery(
    qk.payoutAccounts,
    fetchPayoutAccounts,
  );

  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [kind, setKind] = useState<PayoutAccountKind>("mobile_money");
  const [provider, setProvider] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");

  const accounts = data?.accounts ?? [];
  // Networks are served; banks are not a catalogue, so the bank's name is
  // typed. Inventing a bank list here would go stale the first time one merges.
  const networks = data?.networks ?? [];

  const complete =
    kind === "mobile_money"
      ? Boolean(provider) && number.replace(/\D/g, "").length >= 9 && name.trim().length > 1
      : provider.trim().length > 1 && number.trim().length > 4 && name.trim().length > 1;

  const submit = async () => {
    setBusy(true);
    setSaveError("");
    const result = await savePayoutAccount(
      api,
      kind === "mobile_money"
        ? {
            account_type: "mobile_money",
            account_name: name.trim(),
            mobile_number: number.trim(),
            mobile_network: provider,
          }
        : {
            account_type: "bank",
            account_name: name.trim(),
            bank_name: provider.trim(),
            account_number: number.trim(),
          },
    );
    setBusy(false);
    if (result.ok === false) {
      setSaveError(result.message);
      return;
    }
    setNumber("");
    reload();
  };

  if (loading) {
    return (
      <AppBarScreen title="Payout account" subtitle={SUBTITLE} onBack={() => router.back()}>
        <Loading label="Loading your account" />
      </AppBarScreen>
    );
  }

  return (
    /* No tiles. Nothing on this screen is a figure a rider glances at — it is
       a form, and the one number on it is an account number nobody wants
       rendered 16px bold on a bar in public. */
    <AppBarScreen
      title="Payout account"
      subtitle={SUBTITLE}
      onBack={() => router.back()}
      refreshing={refreshing}
      onRefresh={reload}
    >
      {error ? <ErrorCard message={error} onRetry={reload} /> : null}
      {saveError ? <ErrorCard message={saveError} /> : null}

      {/* Why the next batch would pass this rider over, said before they ask. */}
      {data && !data.is_payable && data.blocked_reason ? (
        <Card style={{ borderColor: t.warn, backgroundColor: t.warnTint }}>
          <CardTitle>The next batch cannot pay you yet</CardTitle>
          <Body style={{ color: t.ink }}>{data.blocked_reason}</Body>
        </Card>
      ) : null}

      {accounts.map((account) => (
        <Card key={account.id}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ gap: 2 }}>
              <CardTitle>
                {account.account_type === "mobile_money"
                  ? account.mobile_network || "Mobile money"
                  : account.bank_name || "Bank"}
              </CardTitle>
              <MetaLabel>
                {account.account_type === "mobile_money"
                  ? account.mobile_number
                  : account.account_number}
              </MetaLabel>
            </View>
            <Pill
              label={account.is_verified ? "VERIFIED" : "CHECKING"}
              tone={account.is_verified ? "ok" : "warn"}
            />
          </Row>
          <Body>{account.account_name}</Body>
          {account.verification_note ? (
            <Body style={{ fontSize: t.fontSize.small }}>{account.verification_note}</Body>
          ) : null}
          {account.account_type === "bank" ? (
            <Body style={{ fontSize: t.fontSize.small, color: t.warn }}>
              The payout batch sends to mobile money only. Add a mobile money account to be paid
              automatically.
            </Body>
          ) : null}
        </Card>
      ))}

      <Card>
        <CardTitle>{accounts.length ? "Change your account" : "Add an account"}</CardTitle>
        {/* Before they type, not after they save. */}
        {data?.change_note ? (
          <Body style={{ fontSize: t.fontSize.small }}>{data.change_note}</Body>
        ) : null}

        <Row gap={6}>
          {([
            { code: "mobile_money" as PayoutAccountKind, label: "Mobile money" },
            { code: "bank" as PayoutAccountKind, label: "Bank" },
          ]).map((k) => {
            const active = kind === k.code;
            return (
              <View
                key={k.code}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onTouchEnd={() => {
                  setKind(k.code);
                  setProvider("");
                }}
                style={{
                  flex: 1,
                  borderRadius: 9,
                  paddingVertical: 10,
                  alignItems: "center",
                  backgroundColor: active ? t.brand.blue : t.surface,
                  borderWidth: 1,
                  borderColor: active ? t.brand.blue : t.border,
                }}
              >
                <MetaLabel color={active ? t.brand.onBrand : t.muted}>
                  {k.label.toUpperCase()}
                </MetaLabel>
              </View>
            );
          })}
        </Row>

        <MetaLabel color={t.muted}>
          {kind === "mobile_money" ? "NETWORK" : "BANK"}
        </MetaLabel>
        {kind === "mobile_money" ? (
          <Row gap={6} style={{ flexWrap: "wrap" }}>
            {networks.map((n) => {
              const active = provider === n.value;
              return (
                <View
                  key={n.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onTouchEnd={() => setProvider(n.value)}
                  style={{
                    borderRadius: 9,
                    paddingVertical: 7,
                    paddingHorizontal: 12,
                    backgroundColor: active ? t.brand.blue : t.surface,
                    borderWidth: 1,
                    borderColor: active ? t.brand.blue : t.border,
                  }}
                >
                  <MetaLabel color={active ? t.brand.onBrand : t.muted}>
                    {n.label.toUpperCase()}
                  </MetaLabel>
                </View>
              );
            })}
          </Row>
        ) : (
          <TextInput
            value={provider}
            onChangeText={setProvider}
            placeholder="Which bank"
            placeholderTextColor={t.faint}
            accessibilityLabel="Bank name"
            style={{
              minHeight: 46,
              borderRadius: t.radius.card,
              borderWidth: 1.5,
              borderColor: t.border,
              paddingHorizontal: 12,
              fontFamily: t.fontFamily.montserrat,
              fontSize: t.fontSize.bodyLg,
              color: t.ink,
              backgroundColor: t.surface,
            }}
          />
        )}

        {kind === "bank" ? (
          <Body style={{ fontSize: t.fontSize.small, color: t.warn }}>
            {data?.note ||
              "The payout batch sends to mobile money only. A bank account is kept on file, but it is not paid automatically."}
          </Body>
        ) : null}

        <MetaLabel color={t.muted}>
          {kind === "mobile_money" ? "MOBILE MONEY NUMBER" : "ACCOUNT NUMBER"}
        </MetaLabel>
        <TextInput
          value={number}
          onChangeText={setNumber}
          placeholder={kind === "mobile_money" ? "024 123 4567" : "1234567890123"}
          placeholderTextColor={t.faint}
          keyboardType="number-pad"
          accessibilityLabel="Account number"
          style={{
            minHeight: 46,
            borderRadius: t.radius.card,
            borderWidth: 1.5,
            borderColor: t.border,
            paddingHorizontal: 12,
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.bodyLg,
            color: t.ink,
            backgroundColor: t.surface,
          }}
        />

        <MetaLabel color={t.muted}>ACCOUNT NAME</MetaLabel>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="As it appears on your ID"
          placeholderTextColor={t.faint}
          accessibilityLabel="Account name"
          style={{
            minHeight: 46,
            borderRadius: t.radius.card,
            borderWidth: 1.5,
            borderColor: t.border,
            paddingHorizontal: 12,
            fontFamily: t.fontFamily.montserrat,
            fontSize: t.fontSize.bodyLg,
            color: t.ink,
            backgroundColor: t.surface,
          }}
        />

        <PrimaryButton
          label={busy ? "Saving…" : "Save this account"}
          onPress={() => void submit()}
          disabled={!complete}
          loading={busy}
        />
      </Card>

      <PrimaryButton
        label="Back to payouts"
        tone="neutral"
        onPress={() => router.replace("/payouts/request")}
      />
    </AppBarScreen>
  );
}
