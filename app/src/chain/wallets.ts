// The kit's own list of wallets (defaultModules) without MetaMask: its module contacts an extension
// as soon as it is created, and logs an error if there is none.
import type { ModuleInterface } from "@creit.tech/stellar-wallets-kit/types";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { BitgetModule } from "@creit.tech/stellar-wallets-kit/modules/bitget";
import { CactusLinkModule } from "@creit.tech/stellar-wallets-kit/modules/cactuslink";
import { DcentModule } from "@creit.tech/stellar-wallets-kit/modules/dcent";
import { FordefiModule } from "@creit.tech/stellar-wallets-kit/modules/fordefi";
import { GhostsigModule } from "@creit.tech/stellar-wallets-kit/modules/ghostsig";
import { HanaModule } from "@creit.tech/stellar-wallets-kit/modules/hana";
import { KleverModule } from "@creit.tech/stellar-wallets-kit/modules/klever";
import { LobstrModule } from "@creit.tech/stellar-wallets-kit/modules/lobstr";
import { OneKeyModule } from "@creit.tech/stellar-wallets-kit/modules/onekey";
import { RabetModule } from "@creit.tech/stellar-wallets-kit/modules/rabet";
import { ScopulyModule } from "@creit.tech/stellar-wallets-kit/modules/scopuly";
import { VarialModule } from "@creit.tech/stellar-wallets-kit/modules/varial";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";

export const walletModules = (): ModuleInterface[] => [
  new AlbedoModule(),
  new BitgetModule(),
  new CactusLinkModule(),
  new DcentModule(),
  new FordefiModule(),
  new GhostsigModule(),
  new HanaModule(),
  new KleverModule(),
  new LobstrModule(),
  new OneKeyModule(),
  new RabetModule(),
  new ScopulyModule(),
  new VarialModule(),
  new xBullModule(),
];
