#include "VidaLocaRealtimeSubsystem.h"
#include "VidaLoca.h"
#include "Dom/JsonObject.h"
#include "Engine/GameInstance.h"
#include "HAL/PlatformTime.h"
#include "Modules/ModuleManager.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "WebSocketsModule.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"

void UVidaLocaRealtimeSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	Collection.InitializeDependency<UVidaLocaApiSubsystem>();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnTokenRefreshed.AddUniqueDynamic(this, &UVidaLocaRealtimeSubsystem::HandleTokenRefreshed);
		}
	}
}

void UVidaLocaRealtimeSubsystem::Deinitialize()
{
	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnTokenRefreshed.RemoveDynamic(this, &UVidaLocaRealtimeSubsystem::HandleTokenRefreshed);
		}
	}
	Disconnect();
	Super::Deinitialize();
}

void UVidaLocaRealtimeSubsystem::HandleTokenRefreshed(const FString& NewAccessToken)
{
	if (NewAccessToken.IsEmpty())
	{
		return;
	}

	const bool bHadSession = !StoredJwtToken.IsEmpty();
	StoredJwtToken = NewAccessToken;

	if (bHadSession && !bIntentionalDisconnect && !IsConnected())
	{
		ReconnectAttempts = 0;
		NextReconnectAtSec = 0.0;
		OpenSocketInternal();
	}
}

void UVidaLocaRealtimeSubsystem::Connect(const FString& JwtToken)
{
	bIntentionalDisconnect = false;
	ReconnectAttempts = 0;
	NextReconnectAtSec = 0.0;
	bIsReconnecting = false;

	if (JwtToken.IsEmpty())
	{
		UE_LOG(LogVidaLoca, Warning, TEXT("Cannot connect to /ws-native without JWT token"));
		return;
	}

	StoredJwtToken = JwtToken;

	if (!MaintenanceTickerHandle.IsValid())
	{
		MaintenanceTickerHandle = FTSTicker::GetCoreTicker().AddTicker(
			FTickerDelegate::CreateUObject(this, &UVidaLocaRealtimeSubsystem::HandleMaintenanceTick),
			1.0f);
	}

	OpenSocketInternal();
}

void UVidaLocaRealtimeSubsystem::OpenSocketInternal()
{
	if (Socket.IsValid())
	{
		if (Socket->IsConnected())
		{
			Socket->Close();
		}
		Socket.Reset();
	}

	if (StoredJwtToken.IsEmpty())
	{
		return;
	}

	if (!FModuleManager::Get().IsModuleLoaded(TEXT("WebSockets")))
	{
		FModuleManager::Get().LoadModule(TEXT("WebSockets"));
	}

	const FString Separator = WsNativeUrl.Contains(TEXT("?")) ? TEXT("&") : TEXT("?");
	const FString FullUrl = FString::Printf(TEXT("%s%stoken=%s"), *WsNativeUrl, *Separator, *StoredJwtToken);

	Socket = FWebSocketsModule::Get().CreateWebSocket(FullUrl, TEXT(""));

	TWeakObjectPtr<UVidaLocaRealtimeSubsystem> WeakThis(this);
	Socket->OnConnected().AddLambda([WeakThis]()
	{
		if (UVidaLocaRealtimeSubsystem* Self = WeakThis.Get())
		{
			Self->ReconnectAttempts = 0;
			Self->NextReconnectAtSec = 0.0;
			Self->bIsReconnecting = false;
			Self->LastPingSentSec = FPlatformTime::Seconds();
			Self->SendEvent(TEXT("ping"), MakeShared<FJsonObject>());
			Self->OnConnectionStateChanged.Broadcast(true);
			UE_LOG(LogVidaLoca, Log, TEXT("Connected to VidaLoca /ws-native"));
		}
	});

	Socket->OnConnectionError().AddLambda([WeakThis](const FString& Error)
	{
		UE_LOG(LogVidaLoca, Error, TEXT("WebSocket error: %s"), *Error);
		if (UVidaLocaRealtimeSubsystem* Self = WeakThis.Get())
		{
			Self->OnConnectionStateChanged.Broadcast(false);
			Self->ScheduleReconnect();
		}
	});

	Socket->OnClosed().AddLambda([WeakThis](int32 StatusCode, const FString& Reason, bool)
	{
		UE_LOG(LogVidaLoca, Warning, TEXT("WebSocket closed (%d): %s"), StatusCode, *Reason);
		if (UVidaLocaRealtimeSubsystem* Self = WeakThis.Get())
		{
			Self->OnConnectionStateChanged.Broadcast(false);
			if (!Self->bIntentionalDisconnect)
			{
				Self->ScheduleReconnect();
			}
		}
	});

	Socket->OnMessage().AddUObject(this, &UVidaLocaRealtimeSubsystem::HandleMessage);
	Socket->Connect();
}

void UVidaLocaRealtimeSubsystem::ScheduleReconnect()
{
	if (bIntentionalDisconnect || StoredJwtToken.IsEmpty())
	{
		return;
	}
	bIsReconnecting = true;
	const double BackoffSec = FMath::Min(15.0, FMath::Pow(2.0, static_cast<double>(FMath::Min(ReconnectAttempts, 4))));
	ReconnectAttempts++;
	NextReconnectAtSec = FPlatformTime::Seconds() + BackoffSec;
}

bool UVidaLocaRealtimeSubsystem::HandleMaintenanceTick(float DeltaTime)
{
	const double Now = FPlatformTime::Seconds();

	if (IsConnected())
	{
		if (Now - LastPingSentSec >= 15.0)
		{
			LastPingSentSec = Now;
			SendEvent(TEXT("ping"), MakeShared<FJsonObject>());
		}
	}
	else if (!bIntentionalDisconnect && NextReconnectAtSec > 0.0 && Now >= NextReconnectAtSec)
	{
		NextReconnectAtSec = 0.0;
		OpenSocketInternal();
	}

	return true;
}

void UVidaLocaRealtimeSubsystem::Disconnect()
{
	bIntentionalDisconnect = true;
	bIsReconnecting = false;
	NextReconnectAtSec = 0.0;
	StoredJwtToken.Empty();

	if (MaintenanceTickerHandle.IsValid())
	{
		FTSTicker::GetCoreTicker().RemoveTicker(MaintenanceTickerHandle);
		MaintenanceTickerHandle.Reset();
	}

	if (Socket.IsValid())
	{
		if (Socket->IsConnected())
		{
			Socket->Close();
		}
		Socket.Reset();
	}

	OnConnectionStateChanged.Broadcast(false);
}

bool UVidaLocaRealtimeSubsystem::IsConnected() const
{
	return Socket.IsValid() && Socket->IsConnected();
}

void UVidaLocaRealtimeSubsystem::SendPlayerMove(
	const FVector& WorldLocationCm,
	float YawDegrees,
	const FString& Anim,
	const FString& VehicleId,
	const FString& VehicleClass,
	bool bIsDrifting)
{
	if (!IsConnected())
	{
		return;
	}

	const double Now = FPlatformTime::Seconds();
	const double MinInterval = 1.0 / FMath::Clamp(static_cast<double>(MoveSyncRateHz), 1.0, 22.0);
	if (Now - LastMoveSentSec < MinInterval)
	{
		return;
	}
	LastMoveSentSec = Now;

	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetNumberField(TEXT("x"), WorldLocationCm.X / 100.0);
	Data->SetNumberField(TEXT("y"), WorldLocationCm.Z / 100.0);
	Data->SetNumberField(TEXT("z"), WorldLocationCm.Y / 100.0);
	Data->SetNumberField(TEXT("rotY"), FMath::DegreesToRadians(YawDegrees));
	Data->SetStringField(TEXT("anim"), Anim);
	if (!VehicleId.IsEmpty())
	{
		Data->SetStringField(TEXT("vehicleId"), VehicleId);
	}
	if (!VehicleClass.IsEmpty())
	{
		Data->SetStringField(TEXT("vehicleClass"), VehicleClass);
	}
	Data->SetBoolField(TEXT("isDrifting"), bIsDrifting);

	SendEvent(TEXT("player:move"), Data);
}

void UVidaLocaRealtimeSubsystem::SendCombatFire(const FVector& MuzzleLocationCm, const FVector& ForwardDir, const FString& WeaponType)
{
	FVector2D Dir2D(ForwardDir.X, ForwardDir.Y);
	if (!Dir2D.Normalize())
	{
		Dir2D = FVector2D(1.0f, 0.0f);
	}

	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetNumberField(TEXT("x"), MuzzleLocationCm.X / 100.0);
	Data->SetNumberField(TEXT("y"), MuzzleLocationCm.Z / 100.0);
	Data->SetNumberField(TEXT("z"), MuzzleLocationCm.Y / 100.0);
	Data->SetNumberField(TEXT("dirX"), Dir2D.X);
	Data->SetNumberField(TEXT("dirZ"), Dir2D.Y);
	Data->SetStringField(TEXT("weaponType"), WeaponType);

	SendEvent(TEXT("combat:fire"), Data);
}

void UVidaLocaRealtimeSubsystem::SendCombatPvpHit(const FString& TargetPlayerId, const FString& AttackType, const FString& WeaponType)
{
	if (TargetPlayerId.IsEmpty())
	{
		return;
	}
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("targetPlayerId"), TargetPlayerId);
	Data->SetStringField(TEXT("attackType"), AttackType.IsEmpty() ? TEXT("SHOT") : AttackType);
	Data->SetStringField(TEXT("weaponType"), WeaponType.IsEmpty() ? TEXT("PISTOL") : WeaponType);
	SendEvent(TEXT("combat:pvp-hit"), Data);
}

void UVidaLocaRealtimeSubsystem::SendZoneChat(const FString& Message)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("message"), Message);
	SendEvent(TEXT("chat:zone"), Data);
}

void UVidaLocaRealtimeSubsystem::SendGlobalChat(const FString& Message)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("message"), Message);
	SendEvent(TEXT("chat:global"), Data);
}

void UVidaLocaRealtimeSubsystem::JoinZone(const FString& LocationId)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("locationId"), LocationId);
	SendEvent(TEXT("zone:join"), Data);
}

void UVidaLocaRealtimeSubsystem::RequestPresence()
{
	SendEvent(TEXT("presence:request"), MakeShared<FJsonObject>());
}

void UVidaLocaRealtimeSubsystem::SendEvent(const FString& EventName, const TSharedPtr<FJsonObject>& Data)
{
	if (!IsConnected())
	{
		return;
	}

	TSharedPtr<FJsonObject> Envelope = MakeShared<FJsonObject>();
	Envelope->SetStringField(TEXT("event"), EventName);
	Envelope->SetObjectField(TEXT("data"), Data.IsValid() ? Data : MakeShared<FJsonObject>());

	FString Serialized;
	TSharedRef<TJsonWriter<>> Writer = TJsonWriterFactory<>::Create(&Serialized);
	FJsonSerializer::Serialize(Envelope.ToSharedRef(), Writer);
	Socket->Send(Serialized);
}

void UVidaLocaRealtimeSubsystem::HandleMessage(const FString& RawJson)
{
	TSharedPtr<FJsonObject> Root;
	TSharedRef<TJsonReader<>> Reader = TJsonReaderFactory<>::Create(RawJson);
	if (!FJsonSerializer::Deserialize(Reader, Root) || !Root.IsValid())
	{
		return;
	}

	FString EventName;
	if (!Root->TryGetStringField(TEXT("event"), EventName))
	{
		return;
	}

	const TSharedPtr<FJsonObject>* DataPtr = nullptr;
	if (!Root->TryGetObjectField(TEXT("data"), DataPtr) || !DataPtr)
	{
		return;
	}
	const TSharedPtr<FJsonObject>& Data = *DataPtr;

	if (EventName == TEXT("pong"))
	{
		if (LastPingSentSec > 0.0)
		{
			CurrentPingMs = static_cast<float>((FPlatformTime::Seconds() - LastPingSentSec) * 1000.0);
		}
		return;
	}

	if (EventName == TEXT("connected"))
	{
		FString DisplayName;
		FString LocationId;
		Data->TryGetStringField(TEXT("playerId"), LocalPlayerId);
		Data->TryGetStringField(TEXT("displayName"), DisplayName);
		Data->TryGetStringField(TEXT("locationId"), LocationId);
		OnConnected.Broadcast(LocalPlayerId, DisplayName, LocationId);
		return;
	}

	if (EventName == TEXT("presence:zone"))
	{
		FString LocationId;
		Data->TryGetStringField(TEXT("locationId"), LocationId);
		const TArray<TSharedPtr<FJsonValue>>* PlayersArray = nullptr;
		const int32 Count = (Data->TryGetArrayField(TEXT("players"), PlayersArray) && PlayersArray) ? PlayersArray->Num() : 0;
		OnPresenceUpdated.Broadcast(LocationId, Count);
		return;
	}

	if (EventName == TEXT("world:snapshot"))
	{
		const TArray<TSharedPtr<FJsonValue>>* PlayersArray = nullptr;
		if (!Data->TryGetArrayField(TEXT("players"), PlayersArray) || !PlayersArray)
		{
			return;
		}
		TArray<FVidaLocaRemotePlayer> Players;
		for (const TSharedPtr<FJsonValue>& Val : *PlayersArray)
		{
			const TSharedPtr<FJsonObject>* PObj = nullptr;
			if (!Val.IsValid() || !Val->TryGetObject(PObj) || !PObj)
			{
				continue;
			}
			FVidaLocaRemotePlayer Remote;
			(*PObj)->TryGetStringField(TEXT("playerId"), Remote.PlayerId);
			if (Remote.PlayerId == LocalPlayerId)
			{
				continue;
			}
			(*PObj)->TryGetStringField(TEXT("displayName"), Remote.DisplayName);
			double Bx = 0.0, By = 0.0, Bz = 0.0, RotY = 0.0;
			(*PObj)->TryGetNumberField(TEXT("x"), Bx);
			(*PObj)->TryGetNumberField(TEXT("y"), By);
			(*PObj)->TryGetNumberField(TEXT("z"), Bz);
			(*PObj)->TryGetNumberField(TEXT("rotY"), RotY);
			Remote.Location = FVector(Bx * 100.0, Bz * 100.0, By * 100.0);
			Remote.YawDegrees = FMath::RadiansToDegrees(static_cast<float>(RotY));
			(*PObj)->TryGetStringField(TEXT("anim"), Remote.Anim);
			(*PObj)->TryGetNumberField(TEXT("hp"), Remote.Hp);
			(*PObj)->TryGetStringField(TEXT("vehicleId"), Remote.VehicleId);
			(*PObj)->TryGetStringField(TEXT("vehicleClass"), Remote.VehicleClass);
			(*PObj)->TryGetBoolField(TEXT("isDrifting"), Remote.bIsDrifting);
			Players.Add(MoveTemp(Remote));
		}
		OnWorldSnapshot.Broadcast(Players);
		return;
	}

	if (EventName == TEXT("player:left"))
	{
		FString PlayerId;
		if (Data->TryGetStringField(TEXT("playerId"), PlayerId))
		{
			OnPlayerLeft.Broadcast(PlayerId);
		}
		return;
	}

	if (EventName == TEXT("combat:shot"))
	{
		FVidaLocaCombatShot Shot;
		Data->TryGetStringField(TEXT("playerId"), Shot.PlayerId);
		double Bx = 0.0, By = 0.0, Bz = 0.0, DirX = 1.0, DirZ = 0.0;
		Data->TryGetNumberField(TEXT("x"), Bx);
		Data->TryGetNumberField(TEXT("y"), By);
		Data->TryGetNumberField(TEXT("z"), Bz);
		Data->TryGetNumberField(TEXT("dirX"), DirX);
		Data->TryGetNumberField(TEXT("dirZ"), DirZ);
		Shot.Origin = FVector(Bx * 100.0, Bz * 100.0, By * 100.0);
		Shot.Direction = FVector(DirX, DirZ, 0.0).GetSafeNormal();
		Data->TryGetStringField(TEXT("weaponType"), Shot.WeaponType);
		OnCombatShot.Broadcast(Shot);
		return;
	}

	if (EventName == TEXT("combat:damaged"))
	{
		FVidaLocaCombatDamage Dmg;
		Data->TryGetStringField(TEXT("attackerId"), Dmg.AttackerId);
		Data->TryGetStringField(TEXT("targetPlayerId"), Dmg.TargetPlayerId);
		Data->TryGetNumberField(TEXT("damage"), Dmg.Damage);
		Data->TryGetNumberField(TEXT("remainingHp"), Dmg.RemainingHp);
		Data->TryGetBoolField(TEXT("knockout"), Dmg.bKnockout);
		Data->TryGetNumberField(TEXT("lootEuros"), Dmg.LootEuros);
		Data->TryGetStringField(TEXT("narrative"), Dmg.Narrative);
		OnCombatDamaged.Broadcast(Dmg);
		return;
	}

	if (EventName == TEXT("chat:message"))
	{
		FString Sender, Msg, Channel;
		Data->TryGetStringField(TEXT("displayName"), Sender);
		Data->TryGetStringField(TEXT("message"), Msg);
		if (!Data->TryGetStringField(TEXT("channel"), Channel))
		{
			Channel = TEXT("zone");
		}
		OnChatMessage.Broadcast(Sender, Msg, Channel);
		return;
	}

	if (EventName == TEXT("world:event"))
	{
		FVidaLocaWorldEvent Ev;
		Data->TryGetStringField(TEXT("type"), Ev.Type);
		Data->TryGetStringField(TEXT("title"), Ev.Title);
		Data->TryGetStringField(TEXT("message"), Ev.Message);
		Data->TryGetStringField(TEXT("zone"), Ev.Zone);
		Data->TryGetStringField(TEXT("severity"), Ev.Severity);
		OnWorldEvent.Broadcast(Ev);
		return;
	}

	if (EventName == TEXT("pursuit:alert") || EventName == TEXT("pursuit:resolved"))
	{
		FString Title, Detail;
		if (!Data->TryGetStringField(TEXT("title"), Title))
		{
			Title = EventName == TEXT("pursuit:alert") ? TEXT("ALERTA POLICIAL") : TEXT("PERSECUCIÓN FINALIZADA");
		}
		Data->TryGetStringField(TEXT("message"), Detail);
		OnPursuitAlert.Broadcast(Title, Detail);
		return;
	}

	if (EventName == TEXT("error"))
	{
		FString ErrMsg;
		Data->TryGetStringField(TEXT("message"), ErrMsg);
		UE_LOG(LogVidaLoca, Warning, TEXT("Server WS error: %s"), *ErrMsg);
	}
}
