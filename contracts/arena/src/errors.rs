use soroban_sdk::contracterror;

/// Every reason the arena refuses. One is missing: missing wasm, or a constructor of the target or
/// checker that fails. A contract can't catch that, so the call fails with the network's own
/// `Error(Context, InvalidAction)`, and only the diagnostic events say more.
#[contracterror]
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u32)]
pub enum Error {
    /// There is no bounty with this number.
    NotFound = 1,
    /// The bounty has been paid or withdrawn.
    Closed = 2,
    /// The attack ran, but the rule isn't broken at the end.
    RuleHolds = 3,
    /// The rule is broken before any attack, so the scene is unfair.
    BrokenAlready = 4,
    /// The reward must be more than zero.
    BadReward = 5,
    /// The purse must be more than zero, and two purses must fit in an `i128`.
    BadPurse = 6,
    /// This arena doesn't take rewards in this token.
    TokenNotAllowed = 7,
    /// A scene and an attack have at most 12 steps each.
    TooManySteps = 8,
    /// A step of the opening scene failed.
    SceneFailed = 9,
    /// The rule gave no usable answer at the start: its function or checker failed or
    /// returned the wrong type.
    RuleUnanswered = 10,
    /// This hunter has already sealed this fingerprint.
    AlreadySealed = 11,
    /// This hunter hasn't sealed exactly this attack and salt.
    NotSealed = 12,
    /// The seal is from this very ledger. Wait for the next one, a few seconds.
    SealTooFresh = 13,
    /// A step of the attack failed. Rehearse it to see which.
    StepFailed = 14,
    /// The sponsor hasn't announced a withdrawal.
    NotAnnounced = 15,
    /// The day of notice isn't over.
    TooEarly = 16,
    /// The reward couldn't be taken from the sponsor: too little, no trustline, or not approved.
    CannotLock = 17,
    /// The reward couldn't be sent: the receiver has no account or no trustline for the token.
    CannotPay = 18,
}
