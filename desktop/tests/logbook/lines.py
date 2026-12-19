"""Real Game.log lines (LIVE 4.10.x, Nov–Dec 2026) with the owner's
handle replaced by `Pilot` and every other handle by an invented one.
Ids are the log's own; nothing here identifies a person."""

T = "[Team_CoreGameplayFeatures]"

LOGIN = ("<2026-12-12T20:20:55.934Z> [Notice] <Legacy login response> [CIG-net] User Login "
         "Success - Handle[Pilot] - Time[186009318] ")

# 5.0 (LIVE, 2026-12-19): the login line above is gone; the name comes
# with the character list and with the hub sign-in. Ids are invented.
LOGIN_50 = ("<2026-12-19T08:23:55.169Z> [Notice] <AccountLoginCharacterStatus_Character> "
            "Character: createdAt 1797613495482 - updatedAt 1797613495952 - geid 200000000001 "
            "- accountId 1000001 - name Pilot - state STATE_CURRENT [Team_GameServices][Login]")
HUB_AUTH = ("<2026-12-19T08:23:57.372Z> [Notice] <CHubClient> [HubAuth] Authentication "
            "{success} : name[Pilot] [Team_GameServices][Login]")
HUB_OTHER = ("<2026-12-19T08:23:57.051Z> [Notice] <CHubClient> connected - status[0] "
             "[Team_GameServices][Login]")

ARRIVE = ("<2026-11-03T18:39:37.772Z> [Notice] <Update Inventory Location> Player [Pilot] is "
          "changing location. Landing [0] -> [4005457614]. Location [0] -> [4005457614]. "
          f"Pending [0] {T}[Inventory]")
LEAVE = ("<2026-11-03T18:54:12.785Z> [Notice] <Update Inventory Location> Player [Pilot] is "
         "changing location. Landing [4005457614] -> [0]. Location [4005457614] -> [467417103]. "
         f"Pending [0] {T}[Inventory]")
ARRIVE_UNKNOWN = ("<2026-11-03T19:20:00.000Z> [Notice] <Update Inventory Location> Player "
                  "[Pilot] is changing location. Landing [0] -> [777000111]. Location "
                  f"[467417103] -> [777000111]. Pending [0] {T}[Inventory]")
REQUEST_INVENTORY = ("<2026-11-03T19:20:30.000Z> [Notice] <RequestLocationInventory> "
                     f"Player[Pilot] requested inventory for Location[RR_ARC_L1] {T}[Inventory]")

UNSTOW = ("<2026-11-09T03:10:44.117Z> [Notice] "
          "<CEntityComponentFreightElevatorUIProvider::FillUnstowRequest> "
          "[FreightElevatorKioskUIProvider] "
          "FreightElevatorKiosk_FreightElevator_Util_HangarMedium_Rund[921870036990] - Processed "
          "bindings into transfer request - Entities: 7, Location: 2026442305 - RequestId: 2, "
          f"ItemBank: 0 {T}[Cargo][Inventory][Missions]")

# a stack put into the box on the elevator, in the freight manager
STACK_MOVED = ("<2026-11-09T03:10:{s}.349Z> [Notice] "
               "<CEntityComponentFreightElevatorUIProvider::RmTokenMoveItemStackResult> "
               "[FreightElevatorKioskUIProvider] "
               "FreightElevatorKiosk_FreightElevator_Util_HangarMedium[982230160968] - "
               "MoveItemStack Success - Moved from: 200000000001:Location:{n} - Updating "
               f"bindings {T}[Cargo][Inventory][Missions]")

BUY = ("<2026-11-03T19:07:46.832Z> [Notice] <CEntityComponentShopUIProvider::SendShopBuyRequest> "
       "Sending SShopBuyRequest - playerId[200000000001] shopId[863691112363] "
       "shopName[SCShop_Cargo_Office] kioskId[863691112366] client_price[49.000000] "
       "itemClassGUID[72b91153-5a3e-4d71-af5c-f6c57ea2891a] itemName[Drink_bottle_cruz_01_lux_a] "
       f"quantity[7]  {T}[Shops][UI]")
BUY_OK = ("<2026-11-03T19:07:47.569Z> [Notice] "
          "<CEntityComponentShopUIProvider::RmShopFlowResponse> "
          "Received ShopFlowResponse - playerId[200000000001] shopId[863691112363] "
          "shopName[SCShop_Cargo_Office] kioskId[863691112366] kioskState[BuyRequestProcessing] "
          f"result[Success] type[Buying] {T}[Shops][UI]")
BUY_FAILED = BUY_OK.replace("result[Success]", "result[InsufficientFunds]")
SELL = ("<2026-09-04T19:53:15.655Z> [Notice] <CEntityComponentShopUIProvider::SendShopSellRequest> "
        "Sending SShopSellRequest - playerId[200000000001] shopId[795176616870] "
        "shopName[SCShop_lt_a_casaba_small_base_a-001] kioskId[795176616872] "
        "client_price[168.000000] itemClassGUID[bc644573-ea0f-4974-b23c-63b24425f639] "
        f"itemName[behr_smg_ballistic_01] quantity[1]  {T}[Shops][UI]")
SELL_OK = ("<2026-09-04T19:53:16.100Z> [Notice] "
           "<CEntityComponentShopUIProvider::RmShopFlowResponse> Received ShopFlowResponse - "
           "playerId[200000000001] shopId[795176616870] "
           "shopName[SCShop_lt_a_casaba_small_base_a-001] kioskId[795176616872] "
           f"kioskState[SellRequestProcessing] result[Success] type[Selling] {T}[Shops][UI]")

COMMODITY_SELL = (
    "<2026-11-09T03:06:19.056Z> [Notice] "
    "<CEntityComponentCommodityUIProvider::SendCommoditySellRequest> Sending "
    "SShopCommoditySellRequest - playerId[200000000001] shopId[917320160635] "
    "shopName[SCShop_Pyro_RestStop_Rund_Admin] kioskId[917320160637] amount[536331.000000] "
    "resourceGUID[86d00bd8-08f7-4231-b375-a609803fc46d] autoLoading[0] quantity[9] "
    "transactionMode[ResourceContainer] Cargo Box Data:  [boxSize[1] | unitAmount[1]] "
    f"{T}[Shops][UI]")
COMMODITY_ERROR = (
    "<2026-11-09T03:06:19.573Z> [Error] "
    "<CEntityComponentCommodityUIProvider::RmToken_CommodityTransactionResponse> Commodity "
    "Transaction Response Error - playerId[200000000001] result[InvalidQuantityError] "
    f"type[Selling] {T}[Shops]")
COMMODITY_BUY = (
    "<2026-07-05T06:17:14.923Z> [Notice] "
    "<CEntityComponentCommodityUIProvider::SendCommodityBuyRequest> Sending "
    "SShopCommodityBuyRequest - playerId[200000000001] shopId[526201244565] "
    "shopName[SCShop_ht_delta_shubin_m_store] kioskId[526201244564] price[348840.000000] "
    "shopPricePerCentiSCU[87.209999] resourceGUID[dc6fbcbb-5990-4ed5-82ee-93152dab7845] "
    "autoLoading[0] quantity[4000.000000 cSCU] Cargo Box Data: boxSize[4.000000] | "
    f"unitAmount[10] {T}[Shops][UI]")
REFINERY = ("<2026-11-05T19:31:22.600Z> [Notice] "
            "<CEntityComponentMiningShopUIProvider::OnRefineryRequest> Sending "
            "SShopRefineryRequest - playerId[200000000001] shopId[906814653997] "
            "shopName[SCShop_RefineryAdmin_ORE] kioskId[906814653995] request[] "
            f"currencyType[UEC] {T}[Shops][UI]")
REFINERY_ERROR = ("<2026-11-05T19:31:23.100Z> [Error] "
                  "<CEntityComponentMiningShopUIProvider::RmToken_RefineryTransactionResponse> "
                  "Commodity Refinery Response Error - playerId[200000000001] "
                  f"result[InvalidQuantityError] type[Selling] {T}[Shops]")
LISTING = ("<2026-11-29T16:40:50.545Z> [Notice] "
           "<CEntityComponentCommodityUIProvider::AddPlayerCommodityItem> AddingCommodityBox - "
           "playerId[200000000001] shopId[929909644573] shopName[SCShop_Pyro_RestStop_Rund_Admin] "
           f"commodityName[] Cargo Box Data:  [boxSize[1] | unitAmount[1]] {T}[Shops][UI]")

JOIN_OWN = ("<2026-11-03T18:48:05.051Z> [Notice] <SHUDEvent_OnNotification> Added notification "
            "\"You have joined channel 'Argo MOLE : Pilot'.")
JOIN_OWN_ECHO = "<2026-11-03T18:48:05.051Z>    \"You have joined channel 'Argo MOLE : Pilot'."
LEFT_OWN = ("<2026-11-03T19:06:20.753Z> [Notice] <SHUDEvent_OnNotification> Added notification "
            "\"You have left the channel 'Argo MOLE : Pilot'.")
JOIN_OTHER = ("<2026-11-03T20:00:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
              "\"You have joined channel 'RSI Zeus Mk II CL : Wingmate'.")

CALLED = ("<2026-11-03T18:42:14.937Z> [Notice] "
          "<CEntityComponentShipListProvider::SetVehicleSpawningInformations> "
          "SetVehicleSpawningInformations - VehicleEntityId: [300000000001], LandingArea: Pilot's")
STOWED_OWN = ("<2026-11-03T18:46:05.303Z> [Notice] "
              "<LandingArea_UnregisterFromExternalSystems_StowingVehicle> [STOWING ON UNREGISTER] "
              "LandingArea_ShipElevator_HangarLargeTop [904121721742] - Attempting to stow "
              "current vehicle [300000000001] due to landing area unregistering. Vehicle Zone "
              "Host [904121721385], IsAuthorityPossible [0] [Team_MissionFeatures][ATC]")
STOWED_SOMEONE = STOWED_OWN.replace("[300000000001]", "[906239665503]")

MOVE = ("<2026-12-12T18:07:37.726Z> [Notice] <Inventory Mgmt Request Queued> Queued Request[54] "
        "Type[Move] for 'Pilot' [200000000001] Source "
        "Inventory[200000000001:Location:1510935576] Target Inventory[400000000001:Container:0]. "
        "Source[Harvestable_Mineral_1H_Hadanite] amount[3] rank[amszrpycdxxpn]. Target[NULL] "
        "amount[0] rank[amsyacrzcijvzu]. Item[NONE] action[None]. RequestInProgress[0] "
        "CurrentProcess[] ")
CARRY = ("<2026-12-12T17:55:56.860Z> [Notice] <Inventory Mgmt Request Queued> Queued Request[34] "
         "Type[Interaction] for 'Pilot' [200000000001] Source "
         "Inventory[400000000001:Container:0] Target Inventory[INVALID]. "
         "Source[Drink_bottle_cruz_01_lux_a] amount[1] rank[amsyacrzcijvzn]. Target[NULL] "
         "amount[0] rank[]. Item[NONE] action[Carry]. RequestInProgress[0] CurrentProcess[] ")
QUERY = MOVE.replace("Type[Move]", "Type[QueryInventory]")
# what the game writes 8 ms after a purchase delivered to the backpack
QUERY_WORN = ("<2026-11-03T19:07:47.577Z> [Notice] <Inventory Mgmt Request Queued> Queued "
              "Request[12] Type[QueryInventory] for 'Pilot' [200000000001] Source "
              "Inventory[400000000001:Container:0] Target Inventory[INVALID]. Source[NULL] "
              "amount[0] rank[]. Target[NULL] amount[0] rank[]. Item[NONE] action[None]. "
              "RequestInProgress[0] CurrentProcess[] ")

RECEIVED = [
    "<2026-11-30T15:51:46.701Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"Trader has sent you:",
    "<2026-11-30T15:51:46.701Z> 2,000,000 aUEC",
    "<2026-11-30T15:51:46.701Z>  : \" [22] to queue. New queue size: 1, MissionId: "
    "[00000000-0000-0000-0000-000000000000], ObjectiveId: [] "
    f"{T}[Missions][Comms]",
    "<2026-11-30T15:51:46.701Z>    \"Trader has sent you:",
    "<2026-11-30T15:51:46.701Z> 2,000,000 aUEC",
    "<2026-11-30T15:51:46.701Z>  : \" [22]",
    "<2026-11-30T15:51:46.703Z> [Notice] <UpdateNotificationItem> Notification \"Trader has "
    "sent you:",
    "<2026-11-30T15:51:46.703Z> 2,000,000 aUEC",
    f"<2026-11-30T15:51:46.703Z>  : \" [22], Action: Next {T}[Missions][Comms]",
]
SENT = [
    "<2026-11-30T16:10:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"You sent Trader:",
    "<2026-11-30T16:10:00.000Z> 150,000 aUEC",
    f"<2026-11-30T16:10:00.000Z>  : \" [23] to queue. New queue size: 1 {T}[Missions][Comms]",
]

# ---- lines that must yield NOTHING ------------------------------------
# other players, things off the list, and near-misses of listed lines
NEGATIVE = [
    # another player's location line (should the game ever write one)
    ARRIVE.replace("[Pilot]", "[Stranger]"),
    # another player's inventory request
    MOVE.replace("'Pilot'", "'Stranger'"),
    # a transfer REQUEST is not a transfer
    "<2026-11-30T15:40:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"Stranger wants to send you 5,000 UEC",
    # party and friend notices: titles are handles, none is read
    "<2026-11-30T15:41:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"Stranger",
    "<2026-11-30T15:41:00.000Z> Party Invite Received: Accept Invitation?",
    "<2026-11-30T15:42:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"New Member Joined",
    "<2026-11-30T15:42:00.000Z> Stranger has joined the party.",
    "<2026-11-30T15:43:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"Friend Added",
    "<2026-11-30T15:43:00.000Z> Stranger",
    # someone else boarding
    "<2026-11-30T15:44:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification "
    "\"Stranger has joined the channel 'Argo MOLE : Pilot'.",
    # tags off the list
    "<2026-11-30T15:45:00.000Z> [Notice] <OnOwnerRemoved> Stranger [123] lost ownership "
    "of item rsi_light_armor_helmet",
    "<2026-11-30T15:45:01.000Z> [Notice] <Adding non kept item> Stranger [123] "
    "behr_rifle_ballistic_01",
    "<2026-11-30T15:45:02.000Z> [Notice] <Inventory Search> Search Text:[stileron]",
    "<2026-11-30T15:45:03.000Z> [Notice] <AccountLoginCharacterStatus_Character> Character: "
    "geid 200000000001 - accountId 1000001 - name Pilot - state STATE_CURRENT ",
    "<2026-11-30T15:45:04.000Z> [Notice] <UpdateNotificationItem> Notification \"Stranger has "
    "sent you:",
    "<2026-11-30T15:45:04.000Z> 9,000,000 aUEC",
    # a ship somebody else called, a hangar somebody else's ship stows in
    CALLED.replace("Pilot's", "Stranger's").replace("300000000001", "111"),
    STOWED_SOMEONE,
    QUERY,
    "",
    "not a log line at all",
]

# 060: the log's own first lines and a clean exit's quit line
STARTED = "<2026-12-13T13:43:12.347Z> Log started on Sun Dec 13 13:43:12 2026"
BUILT = "<2026-12-13T13:43:12.347Z> Built on Nov 18 2026 13:20:14"
# which universe the log is of: nine lines below the opening line
ENV_PUB = "<2026-12-13T13:43:12.349Z> [Trace] Environment:   PUB"
QUIT = ("<2026-12-13T17:27:20.597Z> [Notice] <SystemQuit> CSystem::Quit invoked with - "
        "cause=30016, reason=Quit via console command")
LAST = "<2026-12-13T17:27:20.599Z> [CIG] CCIGBroker::FastShutdown"
# 062: entering and leaving the universe (address and shard made up)
JOIN = ("<2026-12-13T13:44:05.003Z> [Notice] <Join PU> address[10.0.0.1] port[64345] "
        "shard[pub_test_1_1] locationId[1] [Team_GameServices][GIM][Matchmaking]")
LEFT = ("<2026-12-13T15:27:42.126Z> [Notice] <CDisciplineServiceExternal::EndSession> "
        "Ending session [Team_GameSec][AntiCheat][EAC]")
JOIN_AGAIN = JOIN.replace("13:44:05", "16:25:33")
