#include "VidaLocaRealtimeSubsystem.h"
#include "VidaLoca.h"
#include "WebSocketsModule.h"
#include "Serialization/JsonSerializer.h"
#include "Serialization/JsonWriter.h"

void UVidaLocaRealtimeSubsystem::Deinitialize()
{
	Disconnect();
	Super::Deinitialize();
}

void UVidaLocaRealtimeSubsystem::Connect(const FString& JwtToken)
{
	Disconnect();

	if (JwtToken.IsEmpty())
	{
		UE_LOG(LogVidaLoca, Warning, TEXT("Cannot connect to /ws-native without JWT token"));
		return;
	}

	if (!FModuleManager::Get().IsModuleLoaded(TEXT("WebSockets")))
	{
		FModuleManager::Get().LoadModule(TEXT("WebSockets"));
	}

	const FString Separator = WsNativeUrl.Contains(TEXT("?")) ? TEXT("&") : TEXT("?");
	const FString FullUrl = FString::Printf(TEXT("%s%stoken=%s"), *WsNativeUrl, *Separator, *JwtToken);

	Socket = FWebSocketsModule::Get().CreateWebSocket(FullUrl, TEXT(""));
	Socket->OnConnected().AddLambda([]()
	{
		UE_LOG(LogVidaLoca, Log, TEXT("Connected to VidaLoca /ws-native"));
	});
	Socket->OnConnectionError().AddLambda([](const FString& Error)
	{
		UE_LOG(LogVidaLoca, Error, TEXT("WebSocket error: %s"), *Error);
	});
	Socket->OnMessage().AddUObject(this, &UVidaLocaRealtimeSubsystem::HandleMessage);
	Socket->Connect();
}

void UVidaLocaRealtimeSubsystem::Disconnect()
{
	if (Socket.IsValid())
	{
		if (Socket->IsConnected())
		{
			Socket->Close();
		}
		Socket.Reset();
	}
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
	Data->SetBoolField(TEXT("isDrifting"), bIsDrifting);

	SendEvent(TEXT("player:move"), Data);
}

void UVidaLocaRealtimeSubsystem::SendCombatFire(const FVector& MuzzleLocationCm, const FVector& ForwardDir, const FString& WeaponType)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetNumberField(TEXT("x"), MuzzleLocationCm.X / 100.0);
	Data->SetNumberField(TEXT("y"), MuzzleLocationCm.Z / 100.0);
	Data->SetNumberField(TEXT("z"), MuzzleLocationCm.Y / 100.0);
	Data->SetNumberField(TEXT("dirX"), ForwardDir.X);
	Data->SetNumberField(TEXT("dirZ"), ForwardDir.Y);
	Data->SetStringField(TEXT("weaponType"), WeaponType);

	SendEvent(TEXT("combat:fire"), Data);
}

void UVidaLocaRealtimeSubsystem::SendZoneChat(const FString& Message)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("message"), Message);
	SendEvent(TEXT("chat:zone"), Data);
}

void UVidaLocaRealtimeSubsystem::JoinZone(const FString& LocationId)
{
	TSharedPtr<FJsonObject> Data = MakeShared<FJsonObject>();
	Data->SetStringField(TEXT("locationId"), LocationId);
	SendEvent(TEXT("zone:join"), Data);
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
	}
}
