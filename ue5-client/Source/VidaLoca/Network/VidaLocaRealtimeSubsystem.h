#pragma once

#include "CoreMinimal.h"
#include "Subsystems/GameInstanceSubsystem.h"
#include "IWebSocket.h"
#include "VidaLocaTypes.h"
#include "VidaLocaRealtimeSubsystem.generated.h"

DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnWsConnected, const FString&, PlayerId, const FString&, DisplayName, const FString&, LocationId);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsWorldSnapshot, const TArray<FVidaLocaRemotePlayer>&, Players);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsPlayerLeft, const FString&, PlayerId);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsCombatShot, const FVidaLocaCombatShot&, Shot);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOnWsCombatDamaged, const FVidaLocaCombatDamage&, DamageEvent);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_ThreeParams(FOnWsChatMessage, const FString&, SenderName, const FString&, Message, const FString&, Channel);

UCLASS(Config = Engine, DefaultConfig)
class VIDALOCA_API UVidaLocaRealtimeSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	virtual void Deinitialize() override;

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	FString WsNativeUrl = TEXT("wss://vidaloca-mmorpg-clean-production.up.railway.app/ws-native");

	UPROPERTY(Config, EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Config")
	float MoveSyncRateHz = 15.0f;

	UPROPERTY(BlueprintAssignable, Category = "VidaLoca|Realtime")
	FOnWsConnected OnConnected;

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

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void Connect(const FString& JwtToken);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void Disconnect();

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Realtime")
	bool IsConnected() const;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendPlayerMove(const FVector& WorldLocationCm, float YawDegrees, const FString& Anim, const FString& VehicleId = TEXT(""), bool bIsDrifting = false);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendCombatFire(const FVector& MuzzleLocationCm, const FVector& ForwardDir, const FString& WeaponType);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void SendZoneChat(const FString& Message);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Realtime")
	void JoinZone(const FString& LocationId);

private:
	TSharedPtr<IWebSocket> Socket;
	double LastMoveSentSec = 0.0;
	FString LocalPlayerId;

	void SendEvent(const FString& EventName, const TSharedPtr<FJsonObject>& Data);
	void HandleMessage(const FString& RawJson);
};
