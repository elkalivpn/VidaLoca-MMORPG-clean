#include "VidaLocaTelemetrySubsystem.h"
#include "VidaLoca.h"
#include "Engine/GameInstance.h"
#include "Network/VidaLocaApiSubsystem.h"

void UVidaLocaTelemetrySubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	Collection.InitializeDependency<UVidaLocaApiSubsystem>();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			Api->OnManifestLoaded.AddUniqueDynamic(this, &UVidaLocaTelemetrySubsystem::HandleManifestLoaded);
		}
	}
}

void UVidaLocaTelemetrySubsystem::HandleManifestLoaded(const FVidaLocaClientManifest& Manifest)
{
	LatestRemoteVersion = Manifest.LatestClientVersion;
	if (!LatestRemoteVersion.IsEmpty() && LatestRemoteVersion != ClientVersion)
	{
		bUpdateAvailable = true;
		OnUpdateAvailable.Broadcast(LatestRemoteVersion);
		UE_LOG(LogVidaLoca, Log, TEXT("Client update available: local=%s remote=%s"), *ClientVersion, *LatestRemoteVersion);
	}
}

void UVidaLocaTelemetrySubsystem::ReportClientError(const FString& Context, const FString& Detail)
{
	const FString Entry = FString::Printf(TEXT("[%s][%s] %s: %s"), *GetPlatformLabel(), *ClientVersion, *Context, *Detail);
	RecentErrorLog.Add(Entry);
	if (RecentErrorLog.Num() > 40)
	{
		RecentErrorLog.RemoveAt(0);
	}
	UE_LOG(LogVidaLoca, Warning, TEXT("TelemetryError %s"), *Entry);
}

FString UVidaLocaTelemetrySubsystem::GetPlatformLabel() const
{
#if PLATFORM_ANDROID
	return TEXT("Android-Vulkan");
#elif PLATFORM_MAC
	return TEXT("Mac-Metal");
#else
	return TEXT("Win64-DX12");
#endif
}
