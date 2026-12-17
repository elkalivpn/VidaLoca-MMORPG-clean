#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "Containers/Ticker.h"
#include "IWebSocket.h"
#include "VidaLocaTypes.h"
#include "VidaLocaRealtimeSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnWsConnected, const FString&, PlayerId, const FString&, DisplayName, const FString&, LocationId);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsConnectionStateChanged, bool, bConnected);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsWorldSnapshot, const TArray<FVidaLocaRemotePlayer>&, Players);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsPlayerLeft, const FString&, PlayerId);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsCombatShot, const FVidaLocaCombatShot&, Shot);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsCombatDamaged, const FVidaLocaCombatDamage&, DamageEvent);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnWsChatMessage, const FString&, SenderName, const FString&, Message, const FString&, Channel);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsWorldEvent, const FVidaLocaWorldEvent&, EventData);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnWsPresenceUpdated, const FString&, LocationId, int32, OnlineCount);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_TwoParams(FOnWsPursuitAlert, const FString&, Title, const FString&, Detail);

UCLASS(Config = Engine, DefaultConfig)
class VIDALOCA_API UVidaLocaRealtimeSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	virtual void Deinitialize() override;

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	FString WsNativeUrl = TEXT("wss://vidaloca-backend.t6p16811x7vfm.eu-west-1.cs.amazonlightsail.com/ws-native");

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	float MoveSyncRateHz = 15.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	float CurrentPingMs = 0.0f;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Realtime")
	bool bIsReconnecting = false;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsConnected OnConnected;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsConnectionStateChanged OnConnectionStateChanged;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsWorldSnapshot OnWorldSnapshot;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsPlayerLeft OnPlayerLeft;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsCombatShot OnCombatShot;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsCombatDamaged OnCombatDamaged;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsChatMessage OnChatMessage;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsWorldEvent OnWorldEvent;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsPresenceUpdated OnPresenceUpdated;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsPursuitAlert OnPursuitAlert;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void Connect(const FString& JwtToken);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void Disconnect();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Realtime")
	bool IsConnected() const;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendPlayerMove(
		const FVector& WorldLocationCm,
		float YawDegrees,
		const FString& Anim,
		const FString& VehicleId = TEXT(""),
		const FString& VehicleClass = TEXT(""),
		bool bIsDrifting = false);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendCombatFire(const FVector& MuzzleLocationCm, const FVector& ForwardDir, const FString& WeaponType);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendCombatPvpHit(const FString& TargetPlayerId, const FString& AttackType, const FString& WeaponType);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendZoneChat(const FString& Message);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendGlobalChat(const FString& Message);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void JoinZone(const FString& LocationId);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void RequestPresence();

private:
	TSharedPtr<IWebSocket> Socket;
	FTSTicker::FDelegateHandle MaintenanceTickerHandle;
	FString StoredJwtToken;
	FString LocalPlayerId;
	double LastMoveSentSec = 0.0;
	double LastPingSentSec = 0.0;
	double NextReconnectAtSec = 0.0;
	int32 ReconnectAttempts = 0;
	bool bIntentionalDisconnect = false;

	void OpenSocketInternal();
	void ScheduleReconnect();
	bool HandleMaintenanceTick(float DeltaTime);
	void SendEvent(const FString& EventName, const TSharedPtr<FJsonObject>& Data);
	void HandleMessage(const FString& RawJson);

	UFUNCTION()
	void HandleTokenRefreshed(const FString& NewAccessToken);
};
