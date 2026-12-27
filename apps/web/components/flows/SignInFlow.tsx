// SPDX-License-Identifier: Apache-2.0

"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Flight } from "@/components/flows/Flight";
import type { FlowProps } from "@/components/flows/flows";
import { useFlows } from "@/components/flows/FlowsProvider";
import { useSession, type Member } from "@/components/session/SessionProvider";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CopySign } from "@/components/ui/Copy";
import { Icon } from "@/components/ui/Icon";
import { Loading } from "@/components/ui/Page";
import { SheetBody, SheetHead, SheetTitle } from "@/components/ui/Sheet";
import { explain, type Trouble } from "@/lib/explain";
import { browserIdentity } from "@/lib/session/browserKey";
import type { WalletChoice } from "@/lib/session/wallets";

/** Where someone is on their way in. */
type Step = { at: "ways" | "wallets" | "privy" } | { at: "wallet"; name: string };

/** The ways in. Each one ends with a wallet that only its owner can spend from. */
export default function SignInFlow({ then }: FlowProps["signIn"]) {
  const { member, privy } = useSession();
  const { close } = useFlows();
  const [step, setStep] = useState<Step>({ at: "ways" });
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  function go(member: Member) {
    close();
    then?.(member);
  }

  // Someone who was here before is let straight through.
  useEffect(() => {
    if (member?.returning) go(member);
    // Once, when they turn out to be here already.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member]);

  if (member) return <Welcome address={member.account.lightningAddress} label={then ? "Go on" : "Open my wallet"} onGo={() => go(member)} />;

  function show(next: Step) {
    setTrouble(null);
    setStep(next);
  }

  switch (step.at) {
    case "ways":
      return <Ways trouble={trouble} onTrouble={setTrouble} onStep={show} />;
    case "wallets":
      return (
        <Wallets
          trouble={trouble}
          onBack={() => show({ at: "ways" })}
          onAsk={(name) => show({ at: "wallet", name })}
          onTrouble={(trouble) => {
            setTrouble(trouble);
            setStep({ at: "wallets" });
          }}
        />
      );
    case "wallet":
      return (
        <Asking title={`Approve in ${step.name}`} note="It asks twice: to sign you in, and to let your account hold dollars. Neither costs anything." onBack={() => show({ at: "wallets" })} />
      );
    case "privy":
      return privy?.problem ? (
        <Ways trouble={{ title: "Privy did not finish", note: privy.problem }} onTrouble={setTrouble} onStep={show} />
      ) : (
        <Asking title="Finish in the Privy window" note="Your wallet is made as soon as you are logged in." onBack={() => show({ at: "ways" })} />
      );
  }
}

function Ways({ trouble, onTrouble, onStep }: { trouble: Trouble | null; onTrouble: (trouble: Trouble) => void; onStep: (step: Step) => void }) {
  const { status, privy, hasPrivy, enter } = useSession();

  async function withPrivy() {
    onStep({ at: "privy" });
    // Whoever is logged in to Privy already only has our own door left.
    if (!privy?.identity) return privy?.login();
    try {
      await enter(privy.identity);
    } catch (error) {
      onStep({ at: "ways" });
      onTrouble(explain(error, "You could not be signed in"));
    }
  }

  return (
    <>
      <div className="grid place-items-center px-7 pt-11 text-center">
        <Logo className="h-[72px] w-[72px]" />
        <SheetTitle className="mt-4 text-[25px] leading-8">Sign in to Skyjar</SheetTitle>
        <p className="mt-2 max-w-[310px] text-[15.5px] leading-[23px] text-pewter">You get a dollar wallet that only you can spend from, and a Lightning address of your own.</p>
      </div>
      <SheetBody className="space-y-2.5 pt-7">
        {trouble ? <Alert {...trouble} /> : null}
        {hasPrivy ? (
          <Button className="w-full" busy={!privy?.ready} onClick={() => void withPrivy()}>
            Continue with email or Google
          </Button>
        ) : null}
        <Button look={hasPrivy ? "soft" : "solid"} className="w-full" onClick={() => onStep({ at: "wallets" })}>
          <Icon name="wallet" />
          Connect a Stellar wallet
        </Button>
        <Button
          look="soft"
          className="w-full"
          busy={status === "entering" || status === "starting"}
          onClick={() => void enter(browserIdentity()).catch((error: unknown) => onTrouble(explain(error, "You could not be signed in")))}
        >
          Make a wallet in this browser
        </Button>
        <p className="mx-auto max-w-[330px] pt-2 text-center text-[13.5px] leading-5 text-ash">
          A wallet made here needs nothing installed. It lasts until you clear this browser&rsquo;s data.
        </p>
      </SheetBody>
    </>
  );
}

/** Wallets people may have already. */
function Wallets({
  trouble,
  onBack,
  onAsk,
  onTrouble,
}: {
  trouble: Trouble | null;
  onBack: () => void;
  onAsk: (name: string) => void;
  onTrouble: (trouble: Trouble) => void;
}) {
  const { enter } = useSession();
  const [choices, setChoices] = useState<WalletChoice[] | null>(null);

  useEffect(() => {
    void import("@/lib/session/wallets").then(({ listWallets }) => listWallets()).then(setChoices);
  }, []);

  async function connect({ id, name }: WalletChoice) {
    onAsk(name);
    try {
      const { connectWallet } = await import("@/lib/session/wallets");
      await enter(await connectWallet(id));
    } catch (error) {
      onTrouble(explain(error, `${name} is not connected`));
    }
  }

  return (
    <>
      <SheetHead title="Connect a wallet" onBack={onBack} />
      <SheetBody>
        {trouble ? (
          <div className="pb-3">
            <Alert {...trouble} />
          </div>
        ) : null}
        {choices === null ? (
          <Loading rows={5} />
        ) : (
          <ul className="space-y-1">
            {choices.map((choice) => (
              <li key={choice.id}>
                {choice.here ? (
                  <button type="button" onClick={() => void connect(choice)} className={WALLET}>
                    <WalletFace {...choice} />
                    <Icon name="next" className="h-[18px] w-[18px] text-ash" />
                  </button>
                ) : (
                  <a href={choice.url} target="_blank" rel="noreferrer" className={WALLET}>
                    <WalletFace {...choice} />
                    <span className="inline-flex items-center gap-1 text-[14px] text-ash">
                      Get it
                      <Icon name="open" className="h-4 w-4" />
                    </span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="pt-4 text-center text-[13.5px] leading-5 text-ash">Switch your wallet to Testnet first. It asks you before it signs anything.</p>
      </SheetBody>
    </>
  );
}

const WALLET = "flex w-full items-center gap-3.5 rounded-field p-2.5 text-left transition duration-200 hover:bg-white/[0.06]";

function WalletFace({ id, name, here }: WalletChoice) {
  return (
    <>
      <Image src={`/wallets/${id}.png`} alt="" width={44} height={44} unoptimized className={`rounded-[13px] ${here ? "" : "opacity-60 saturate-50"}`} />
      <span className="min-w-0 flex-1">
        <span className={`block text-[16px] font-medium ${here ? "text-paper" : "text-smoke"}`}>{name}</span>
        {here ? <span className="block text-[13.5px] text-mint">In this browser</span> : null}
      </span>
    </>
  );
}

/** Someone else has the next move. */
function Asking({ title, note, onBack }: { title: string; note: string; onBack: () => void }) {
  return (
    <>
      <Flight pose={{ night: "filling", dawn: "empty" }} />
      <SheetBody className="text-center">
        <SheetTitle className="text-[25px] leading-8">{title}</SheetTitle>
        <p className="mx-auto mt-2 max-w-[330px] text-[15.5px] leading-[23px] text-pewter">{note}</p>
        <Button look="quiet" className="mt-5 w-full" onClick={onBack}>
          Use something else
        </Button>
      </SheetBody>
    </>
  );
}

function Welcome({ address, label, onGo }: { address: string; label: string; onGo: () => void }) {
  return (
    <>
      <Flight pose={{ night: "full", dawn: "full", end: "done" }} />
      <SheetBody className="text-center">
        <SheetTitle className="text-[27px] leading-9">You&rsquo;re in</SheetTitle>
        <p className="mx-auto mt-2 max-w-[330px] text-[15.5px] leading-[23px] text-pewter">This is your Lightning address. People pay it in bitcoin, and you get dollars.</p>
        <div className="mt-5 flex items-center gap-2 rounded-field bg-white/[0.05] py-2.5 pl-4 pr-2.5 text-left">
          <span className="min-w-0 flex-1 break-all text-[16px] font-medium">{address}</span>
          <CopySign text={address} what="your address" />
        </div>
        <Button className="mt-5 w-full" onClick={onGo}>
          {label}
        </Button>
      </SheetBody>
    </>
  );
}
